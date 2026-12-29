//! Plain text for hosts that consume the typed speech effect directly.
use super::{Battery, Footpad, Source, Speech, TemperatureSource};

impl Speech {
    pub fn phrase(&self) -> String {
        if let Some(battery) = self.battery {
            return match battery {
                Battery::Low => "Battery low",
                Battery::OverVoltage => "Over voltage",
            }
            .into();
        }
        let mut parts = Vec::new();
        if let Some(temperatures) = &self.temperatures {
            if let Some(cells) = temperatures.battery_cells {
                parts.push(format!("Battery cell temp, {cells}"));
            }
            if let Some(component) = &temperatures.component {
                let label = match component.source {
                    TemperatureSource::Controller => "Controller",
                    TemperatureSource::Motor => "Motor",
                    TemperatureSource::BmsCircuitry => "BMS",
                };
                parts.push(format!("{label} temp, {}", component.degrees));
            }
        }
        if let Some(footpad) = self.footpad {
            parts.push(
                match footpad {
                    Footpad::Left => "left footpad off",
                    Footpad::Right => "right footpad off",
                    Footpad::Both => "both footpads off",
                }
                .into(),
            );
        }
        if let Some(load) = &self.load {
            let label = match load.source {
                Source::Duty => "duty",
                Source::Battery => "battery",
                Source::Motor => "motor",
            };
            parts.push(format!("{label} {} percent", load.percent));
        }
        if let Some(speed) = self.speed {
            let unit = if self.imperial { "miles" } else { "kilometres" };
            parts.push(format!("{speed} {unit} per hour"));
        }
        parts.join(", ")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::announcements::{SpokenLoad, SpokenTemperature, SpokenTemperatures};

    #[test]
    fn speech_uses_native_order_labels_and_units() {
        let mut speech = Speech {
            id: 1,
            expires_at_ms: 10000,
            volume: 50,
            lower_other_audio: false,
            battery: None,
            temperatures: None,
            footpad: None,
            load: Some(SpokenLoad {
                source: Source::Motor,
                percent: 78,
            }),
            speed: Some(32),
            imperial: false,
        };
        assert_eq!(speech.phrase(), "motor 78 percent, 32 kilometres per hour");
        speech.imperial = true;
        for (source, label, footpad, position, load, name) in [
            (
                TemperatureSource::BmsCircuitry,
                "BMS",
                Footpad::Both,
                "both footpads",
                Source::Duty,
                "duty",
            ),
            (
                TemperatureSource::Controller,
                "Controller",
                Footpad::Left,
                "left footpad",
                Source::Battery,
                "battery",
            ),
            (
                TemperatureSource::Motor,
                "Motor",
                Footpad::Right,
                "right footpad",
                Source::Motor,
                "motor",
            ),
        ] {
            speech.temperatures = Some(SpokenTemperatures {
                battery_cells: Some(90),
                component: Some(SpokenTemperature {
                    source,
                    degrees: 125,
                }),
            });
            speech.footpad = Some(footpad);
            speech.load.as_mut().unwrap().source = load;
            assert_eq!(
                speech.phrase(),
                format!(
                    "Battery cell temp, 90, {label} temp, 125, {position} off, {name} 78 percent, 32 miles per hour"
                )
            );
        }
        speech.battery = Some(Battery::Low);
        assert_eq!(speech.phrase(), "Battery low");
        speech.battery = Some(Battery::OverVoltage);
        assert_eq!(speech.phrase(), "Over voltage");
    }
}
