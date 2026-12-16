//! VESC fault bytes and stable names used by Refloat telemetry and session records.

macro_rules! firmware_faults {
    ($($variant:ident = $code:literal => $name:literal),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, Eq, PartialEq)]
        #[repr(u8)]
        pub enum FirmwareFault {
            $($variant = $code,)+
            // Reserved by the existing normalized sample format. The original
            // firmware byte is kept separately, including for unrecognized faults.
            Unknown = 28,
        }

        impl FirmwareFault {
            /// Callers handle the no-fault sentinel (zero) before decoding.
            pub const fn from_raw(code: u8) -> Self {
                match code {
                    $($code => Self::$variant,)+
                    _ => Self::Unknown,
                }
            }

            pub const fn record_code(self) -> u8 {
                self as u8
            }

            pub const fn name(self) -> &'static str {
                match self {
                    $(Self::$variant => $name,)+
                    Self::Unknown => "unknown",
                }
            }
        }
    };
}

firmware_faults! {
    OverVoltage = 1 => "overVoltage",
    UnderVoltage = 2 => "underVoltage",
    Driver = 3 => "driver",
    AbsoluteOverCurrent = 4 => "absoluteOverCurrent",
    ControllerOverTemperature = 5 => "controllerOverTemperature",
    MotorOverTemperature = 6 => "motorOverTemperature",
    GateDriverOverVoltage = 7 => "gateDriverOverVoltage",
    GateDriverUnderVoltage = 8 => "gateDriverUnderVoltage",
    McuUnderVoltage = 9 => "mcuUnderVoltage",
    WatchdogReset = 10 => "watchdogReset",
    EncoderSpi = 11 => "encoderSpi",
    EncoderSinCosBelowMinimum = 12 => "encoderSinCosBelowMinimum",
    EncoderSinCosAboveMaximum = 13 => "encoderSinCosAboveMaximum",
    FlashCorruption = 14 => "flashCorruption",
    CurrentSensorOffset1 = 15 => "currentSensorOffset1",
    CurrentSensorOffset2 = 16 => "currentSensorOffset2",
    CurrentSensorOffset3 = 17 => "currentSensorOffset3",
    UnbalancedCurrents = 18 => "unbalancedCurrents",
    Brake = 19 => "brake",
    ResolverLossOfTracking = 20 => "resolverLossOfTracking",
    ResolverDegradationOfSignal = 21 => "resolverDegradationOfSignal",
    ResolverLossOfSignal = 22 => "resolverLossOfSignal",
    AppConfigFlashCorruption = 23 => "appConfigFlashCorruption",
    MotorConfigFlashCorruption = 24 => "motorConfigFlashCorruption",
    EncoderNoMagnet = 25 => "encoderNoMagnet",
    EncoderMagnetTooStrong = 26 => "encoderMagnetTooStrong",
    PhaseFilter = 27 => "phaseFilter",
}

#[test]
fn known_faults_have_distinct_names_and_round_trip() {
    let mut names = std::collections::BTreeSet::new();
    for byte in 1..=u8::MAX {
        let fault = FirmwareFault::from_raw(byte);
        if fault == FirmwareFault::Unknown {
            assert_eq!(fault.record_code(), 28);
        } else {
            assert_eq!(fault.record_code(), byte);
            assert_ne!(fault.name(), "unknown");
            assert!(names.insert(fault.name()));
        }
    }
}
