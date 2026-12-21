//! Estimation belongs to the process-owned connection, never a view or reader.
use crate::battery_estimator::{Configuration, Estimate, Temporal, UnavailableReason, observe};
use crate::{BackendService, operations::Failure};
#[derive(Clone, PartialEq)]
pub(crate) struct State {
    pub estimate: Estimate,
    config: Configuration,
    temporal: Temporal,
    last_sequence: Option<u64>,
    controller: Option<[u8; 12]>,
    sample_time: Option<u64>,
    dirty: bool,
    reset_pending: bool,
    applicable: bool,
    controller_series: Option<u8>,
}
impl Default for State {
    fn default() -> Self {
        Self {
            estimate: Estimate::unavailable(UnavailableReason::NotApplicable),
            config: Configuration::default(),
            temporal: Temporal::default(),
            last_sequence: None,
            controller: None,
            sample_time: None,
            dirty: true,
            reset_pending: true,
            applicable: false,
            controller_series: None,
        }
    }
}
impl State {
    /// Estimation validation has already checked the profile, counts and controller.
    /// Missing voltage does not invalidate otherwise confirmed configuration.
    fn full_cell_voltage(&self) -> Option<f64> {
        if !matches!(
            self.estimate.unavailable_reason,
            None | Some(UnavailableReason::MissingVoltage)
        ) {
            return None;
        }
        let profile = float_view_product_store::battery_catalog::profile(
            self.estimate.profile_id.as_deref()?,
        )?;
        Some(profile.curves[0].volts[0])
    }

    pub(crate) fn full_charge_voltage(&self) -> Option<f64> {
        Some(self.full_cell_voltage()? * f64::from(self.estimate.series_count?))
    }

    pub(crate) fn high_cell(&self, cells: &[f64]) -> Option<usize> {
        if cells.len() != usize::from(self.estimate.series_count?) {
            return None;
        }
        let mut highest = self.full_cell_voltage()?;
        let mut number = None;
        for (index, &volts) in cells.iter().enumerate() {
            if volts.is_finite() && volts > highest {
                highest = volts;
                number = Some(index + 1);
            }
        }
        number
    }

    pub fn reconnect(&mut self) {
        self.reset_pending = true;
    }
    pub fn controller(&mut self, identity: [u8; 12]) -> bool {
        let changed = self.controller.is_some_and(|old| old != identity);
        if changed {
            *self = Self::default();
        }
        self.controller = Some(identity);
        changed
    }
    pub fn accept(&mut self, sequence: u64, time: u64) -> bool {
        if !self.reset_pending
            && (self.last_sequence.is_some_and(|old| sequence <= old)
                || self.sample_time.is_some_and(|old| time < old))
        {
            return false;
        }
        if self.reset_pending {
            self.temporal.interrupt();
        }
        self.reset_pending = false;
        self.last_sequence = Some(sequence);
        self.sample_time = Some(time);
        self.dirty = true;
        true
    }
}
impl BackendService {
    pub(crate) fn accept_battery_sample(
        &mut self,
        sample: float_view_application_runtime::telemetry::NormalizedSample,
    ) -> Result<(), Failure> {
        let load = float_view_application_runtime::load::calculate(
            &sample,
            self.runtime.snapshot().application.current_limits.as_ref(),
        );
        if let Some(active) = self.policy.active.as_mut()
            && active
                .battery
                .accept(sample.sequence, self.policy.exchange.now)
        {
            active.latest_load = load;
            active.latest = Some(sample);
            // Consume every accepted observation, even when a transport fact yields a batch.
            self.refresh_battery()?;
        }
        Ok(())
    }
    pub(crate) fn refresh_battery(&mut self) -> Result<(), Failure> {
        let Some(active) = self.policy.active.as_mut() else {
            return Ok(());
        };
        let profile = active
            .board
            .as_ref()
            .map(|b| self.store.profile(&b.saved_device_id))
            .transpose()
            .map_err(crate::store_failure)?;
        active.live_widget_slots = if active.saved {
            profile
                .as_ref()
                .map(|p| p.live_widget_slots())
                .unwrap_or_else(|| float_view_product_store::Settings::default().live_widget_slots)
        } else {
            self.policy.settings.live_widget_slots.clone()
        };
        let config = profile
            .as_ref()
            .map(|p| {
                let count = |key: &str| {
                    p.values
                        .get(key)
                        .and_then(|v| v.as_f64())
                        .filter(|v| v.is_finite() && v.fract() == 0. && (0.0..=255.0).contains(v))
                        .map(|v| v as u8)
                };
                Configuration {
                    profile_id: p
                        .values
                        .get("batteryCellProfileId")
                        .and_then(|v| v.as_str())
                        .map(str::to_owned),
                    series: count("seriesCount"),
                    parallel: count("parallelCount"),
                    capacity_ah: p.values.get("batteryCapacityAh").and_then(|v| v.as_f64()),
                    minimum_v: p
                        .values
                        .get("batteryMinimumCellVoltageV")
                        .and_then(|v| v.as_f64())
                        .or(Some(3.0)),
                }
            })
            .unwrap_or_default();
        let runtime = self.runtime.snapshot().application;
        let battery = &mut active.battery;
        let applicable = active.saved && !runtime.standalone_bms;
        if applicable != battery.applicable {
            battery.applicable = applicable;
            battery.dirty = true;
        }
        // Retain the last known controller count while reconnecting, just like
        // the retained sample. A new ready controller supplies its own facts.
        if runtime.phase == float_view_application_runtime::coordinator::Phase::Ready {
            let series = runtime
                .current_limits
                .as_ref()
                .and_then(|l| l.battery_series_cells);
            if series != battery.controller_series {
                battery.controller_series = series;
                battery.dirty = true;
            }
        }
        if config != battery.config {
            battery.dirty = true;
            battery.temporal = Temporal::default();
            battery.config = config;
        }
        if !battery.dirty {
            battery.estimate.profile_revision = profile.as_ref().map(|p| p.revision);
            return Ok(());
        }
        battery.dirty = false;
        let (mut result, observation) = observe(
            &battery.config,
            profile.as_ref().map(|p| p.revision),
            active.latest.as_ref().map(|s| s.sequence),
            battery.applicable,
            battery.controller_series,
            active.latest.as_ref().and_then(|s| s.pack_voltage_v),
            active.latest.as_ref().and_then(|s| s.battery_current_a),
        );
        if let (Some(sample), Some(time)) = (&active.latest, battery.sample_time) {
            battery.temporal.update(
                &mut result,
                observation,
                &battery.config,
                time,
                sample.battery_current_a,
                sample.charging == Some(true),
            );
        }
        battery.estimate = result;
        Ok(())
    }
}

#[test]
fn only_a_matching_configured_pack_identifies_the_highest_above_full_cell() {
    let mut state = State::default();
    let mut cells = [4.2; 20];
    cells[18] = 4.215;
    assert_eq!(state.high_cell(&cells), None);
    state.estimate.profile_id = Some("molicel-p45b".into());
    state.estimate.series_count = Some(20);
    state.estimate.unavailable_reason = None;
    assert_eq!(state.high_cell(&cells), Some(19));
    assert_eq!(state.high_cell(&cells[..19]), None);
    assert_eq!(state.high_cell(&[4.2; 20]), None);
    cells[0] = 4.216;
    assert_eq!(state.high_cell(&cells), Some(1));
    state.estimate.unavailable_reason = Some(UnavailableReason::SeriesMismatch);
    assert_eq!(state.high_cell(&cells), None);
}
