use super::*;
use float_view_session_history_kernel::energy::{DRAWN, EnergyCounters, RECOVERED};

#[derive(Default, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RideStats {
    pub average_speed_kph: Option<f64>,
    pub first_battery_level: Option<f64>,
    pub last_battery_level: Option<f64>,
    pub first_voltage_v: Option<f64>,
    pub last_voltage_v: Option<f64>,
    pub min_voltage_v: Option<f64>,
    pub max_controller_temp_c: Option<f64>,
    pub max_motor_temp_c: Option<f64>,
    pub peak_draw_w: Option<f64>,
    pub peak_regen_w: Option<f64>,
    pub consumed_wh: Option<f64>,
    pub recovered_wh: Option<f64>,
}

fn peak(target: &mut Option<f64>, value: Option<f64>) {
    if let Some(value) = value {
        *target = Some(target.map_or(value, |old| old.max(value)));
    }
}

impl SessionReader {
    /// One ordered pass over the retained prefix. Reduced plots cannot preserve
    /// the pairing of voltage and current, or the duration of each speed.
    pub fn ride_stats(
        &mut self,
        end: u64,
        boundary: PublishedBoundary,
    ) -> Result<RideStats, ReaderError> {
        let cancelled = self.cancelled.clone();
        let tx = self.deferred()?;
        validate_boundary(&tx, boundary)?;
        let fields = read_fields(&tx)?;
        let has = |name: &str| {
            fields
                .iter()
                .any(|f| f.name == name && f.first_sequence <= boundary.sample_sequence)
        };
        let (drawn, recovered) = (has(DRAWN), has(RECOVERED));
        let mut statement = tx.prepare(
            "SELECT monotonic_elapsed_ms, sequence, ride_state, speed_kph,
                raw_pack_voltage_v, battery_current_a, controller_temp_c, motor_temp_c,
                watt_hours_drawn_wh, watt_hours_charged_wh,
                json_extract(extension_json, '$.estimatedBatteryLevel'),
                sequence IN (SELECT source_sample_sequence FROM session_event
                    WHERE kind = 'recordingBoundary' AND sequence <= ?1 AND source_sample_sequence IS NOT NULL)
             FROM sample WHERE sequence <= ?2 AND monotonic_elapsed_ms <= ?3
             ORDER BY monotonic_elapsed_ms, sequence LIMIT ?4"
        ).map_err(map_sqlite)?;
        let mut rows = statement
            .query([
                to_i64(boundary.event_sequence)?,
                to_i64(boundary.sample_sequence)?,
                to_i64(end)?,
                (MAX_RIDE_TIME_SOURCE_ROWS + 1) as i64,
            ])
            .map_err(map_sqlite)?;
        let mut stats = RideStats::default();
        let mut energy = EnergyCounters::default();
        let mut previous = None;
        let mut riding_ms = 0;
        let mut weighted_speed = 0.;
        let mut count = 0;
        while let Some(row) = rows.next().map_err(map_sqlite)? {
            count += 1;
            if count > MAX_RIDE_TIME_SOURCE_ROWS {
                return Err(ReaderError::InvalidInput);
            }
            if cancelled.load(Ordering::Relaxed) {
                return Err(ReaderError::Cancelled);
            }
            let number = |i: usize| row.get::<_, Option<f64>>(i).map_err(map_sqlite);
            let elapsed: u64 = row.get(0).map_err(map_sqlite)?;
            let sequence = row.get(1).map_err(map_sqlite)?;
            let phase = ride_phase(
                row.get_ref(2)
                    .map_err(map_sqlite)?
                    .as_str()
                    .map_err(|_| ReaderError::Corrupt)?,
            )?;
            let speed = number(3)?
                .filter(|_| phase == RidePhase::Riding)
                .map(f64::abs);
            if let (Some((start, last)), Some(current)) = (previous, speed)
                && !row.get::<_, bool>(11).map_err(map_sqlite)?
            {
                let duration = elapsed - start;
                weighted_speed += (last + current) * 0.5 * duration as f64;
                riding_ms += duration;
            }
            previous = speed.map(|v| (elapsed, v));
            if let Some(voltage) = number(4)? {
                stats.first_voltage_v.get_or_insert(voltage);
                stats.last_voltage_v = Some(voltage);
                stats.min_voltage_v = Some(stats.min_voltage_v.unwrap_or(voltage).min(voltage));
                if let Some(power) = number(5)?
                    .map(|amps| amps * voltage)
                    .filter(|p| p.is_finite())
                {
                    peak(&mut stats.peak_draw_w, Some(power.max(0.)));
                    peak(&mut stats.peak_regen_w, Some((-power).max(0.)));
                }
            }
            peak(&mut stats.max_controller_temp_c, number(6)?);
            peak(&mut stats.max_motor_temp_c, number(7)?);
            if let Some(level) = number(10)?.filter(|v| (0.0..=1.0).contains(v)) {
                stats.first_battery_level.get_or_insert(level);
                stats.last_battery_level = Some(level);
            }
            // As in the energy chart, an absent counter supplies a constant zero
            // only for establishing the baseline of the other counter.
            energy.observe(
                elapsed,
                sequence,
                phase,
                [
                    if drawn { number(8)? } else { Some(0.) },
                    if recovered { number(9)? } else { Some(0.) },
                ],
            );
        }
        if riding_ms > 0 {
            stats.average_speed_kph = Some(weighted_speed / riding_ms as f64);
        }
        if let Some([used, regen]) = energy.totals() {
            stats.consumed_wh = drawn.then_some(used);
            stats.recovered_wh = recovered.then_some(regen);
        }
        Ok(stats)
    }
}
