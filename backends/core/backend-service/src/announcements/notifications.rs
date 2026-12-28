//! Project automatic attempts only. Keep warning membership across cooldowns,
//! removing recovered conditions even when no new announcement is due.
use super::*;

#[derive(Default)]
pub(super) struct Warning {
    generation: Option<u64>,
    battery: Option<Battery>,
    temperatures: Option<(bool, Option<TemperatureSource>)>,
    temperature_body: Option<String>,
}

impl State {
    pub(crate) fn clear_notifications(&mut self, exchange: &mut crate::os::Exchange) {
        exchange.ride_event = None;
        if self.warning.battery.is_some() {
            exchange.battery_warning = Some(Effect::BatteryWarning { body: None });
        }
        if self.warning.temperature_body.is_some() {
            exchange.temperature_warning = Some(Effect::TemperatureWarning { body: None });
        }
        self.warning = Warning::default();
    }
}

impl crate::policy::Policy {
    fn current_history(&self) -> bool {
        self.active
            .as_ref()
            .is_some_and(|a| match &self.announcements.history_session {
                Some(id) => a
                    .session
                    .as_ref()
                    .is_some_and(|session| session.session_id == *id),
                None => !a.saved,
            })
    }

    pub(crate) fn announcement_history(
        &self,
    ) -> impl Iterator<Item = &crate::facts::AnnouncementEntry> {
        self.current_history()
            .then_some(&self.announcements.history)
            .into_iter()
            .flatten()
    }

    pub(crate) fn prune_announcement_history(&mut self) {
        // An explicitly paused saved ride can resume on a new connection.
        let paused = self.ride.as_ref().is_some_and(|ride| {
            self.announcements.history_session.as_ref() == Some(&ride.session_id)
        });
        if !paused && !self.announcements.history.is_empty() && !self.current_history() {
            self.announcements.history.clear();
        }
    }
}

impl BackendService {
    pub(super) fn publish_announcements(
        &mut self,
        generation: Option<u64>,
        battery_attempt: Option<Battery>,
        temperatures: Option<&SpokenTemperatures>,
        temperature_due: bool,
        event: Option<(Option<Footpad>, Option<Winner>, Option<f64>)>,
    ) {
        let settings = &self.policy.settings;
        let state = &mut self.policy.announcements;
        let exchange = &mut self.policy.exchange;
        let notify = generation.filter(|_| settings.announcements.notifications_enabled);
        if state.warning.generation != notify {
            state.clear_notifications(exchange);
            state.warning.generation = notify;
        }
        let Some(active) = self.policy.active.as_ref().filter(|_| generation.is_some()) else {
            return;
        };
        // Muted attempts need their own minute gap. If speech becomes available
        // again, always record the first actual phrase, even inside that gap.
        let temperature_due = temperature_due
            && (state.can_speak(&settings.announcements)
                || state.last_temperature_alert.is_none_or(|last| {
                    exchange.now.saturating_sub(last)
                        >= settings.announcements.repeat_interval_seconds.max(60) * 1000
                }));
        if temperature_due {
            state.last_temperature_alert = Some(exchange.now);
        }
        let units = settings.unit_preferences.temperature;
        if event.is_some() || battery_attempt.is_some() || temperature_due {
            use crate::facts::AlertKind;
            let kind = if battery_attempt.is_some() {
                AlertKind::Battery
            } else if temperature_due {
                AlertKind::Temperature
            } else {
                match event {
                    Some((Some(_), _, _)) => AlertKind::Footpad,
                    Some((_, Some(_), _)) => AlertKind::Load,
                    _ => AlertKind::Speed,
                }
            };
            let mut parts = Vec::new();
            if let Some((footpad, load, speed)) = event {
                append_event(
                    &mut parts,
                    footpad,
                    load,
                    speed,
                    settings.unit_preferences.speed,
                );
                if notify.is_some() {
                    exchange.ride_event = Some(Effect::RideAnnouncement {
                        body: parts.join(" · "),
                    });
                }
            }
            if let Some(kind) = battery_attempt {
                parts.push(battery_text(kind));
            }
            if let Some(values) = temperatures.filter(|_| temperature_due) {
                append_temperatures(&mut parts, values, units);
            }
            let session = active.session.as_ref().map(|s| s.session_id.as_str());
            if state.history_session.as_deref() != session {
                state.history.clear();
                state.history_session = session.map(str::to_owned);
            }
            state.sequence += 1;
            state.history.push_front(crate::facts::AnnouncementEntry {
                id: state.sequence,
                fired_at: crate::projection::date(exchange.epoch),
                kind,
                parts,
            });
            state.history.truncate(100);
        }
        if notify.is_none() {
            return;
        }
        let warning = &mut state.warning;
        let battery = battery_attempt.or_else(|| {
            warning.battery.filter(|kind| {
                settings.announcements.battery_charge_enabled
                    && state.battery.warning(exchange.now) == Some(*kind)
            })
        });
        if warning.battery != battery {
            warning.battery = battery;
            exchange.battery_warning = Some(Effect::BatteryWarning {
                body: battery.map(battery_text),
            });
        }
        // Remove a cooled or stale group immediately, even during the repeat gap.
        let groups = temperatures
            .filter(|_| temperature_due || warning.temperatures.is_some())
            .map(|t| {
                (
                    t.battery_cells.is_some(),
                    t.component.as_ref().map(|c| c.source),
                )
            });
        if !temperature_due && warning.temperatures == groups {
            return;
        }
        warning.temperatures = groups;
        let body = temperatures.filter(|_| groups.is_some()).map(|values| {
            let mut parts = Vec::new();
            append_temperatures(&mut parts, values, units);
            parts.join(" · ")
        });
        if warning.temperature_body != body {
            warning.temperature_body.clone_from(&body);
            exchange.temperature_warning = Some(Effect::TemperatureWarning { body });
        }
    }
}

fn append_event(
    parts: &mut Vec<String>,
    footpad: Option<Footpad>,
    load: Option<Winner>,
    speed: Option<f64>,
    units: UnitPreference,
) {
    if let Some(side) = footpad {
        parts.push(
            match side {
                Footpad::Both => "Both footpads released",
                Footpad::Left => "Left footpad released",
                Footpad::Right => "Right footpad released",
            }
            .to_owned(),
        );
    }
    if let Some(load) = load.map(rounded_load) {
        let label = match load.source {
            Source::Duty => "Duty cycle",
            Source::Motor => "Motor load",
            Source::Battery => "Battery load",
        };
        parts.push(format!("{label} {}%", load.percent));
    }
    if let Some(speed) = speed {
        let imperial = units == UnitPreference::Imperial;
        let unit = if imperial { "mph" } else { "km/h" };
        parts.push(format!("{} {unit}", rounded_speed(speed, imperial)));
    }
}

fn battery_text(kind: Battery) -> String {
    match kind {
        Battery::Low => "Low battery voltage",
        Battery::OverVoltage => "High battery voltage",
    }
    .to_owned()
}

fn append_temperatures(
    parts: &mut Vec<String>,
    values: &SpokenTemperatures,
    units: UnitPreference,
) {
    let unit = if units == UnitPreference::Imperial {
        "°F"
    } else {
        "°C"
    };
    if let Some(cells) = values.battery_cells {
        parts.push(format!("Battery cells {cells}{unit}"));
    }
    if let Some(component) = &values.component {
        let label = match component.source {
            TemperatureSource::Controller => "Controller",
            TemperatureSource::Motor => "Motor",
            TemperatureSource::BmsCircuitry => "BMS circuitry",
        };
        parts.push(format!("{label} {}{unit}", component.degrees));
    }
}
