//! Admission and fixed stock VESC joystick payload for Refloat UART tilt.
use super::{
    CAN_PROBE_TIMEOUT_MS, ConnectionApplicationCoordinator, CoordinatorError, Phase, compatibility,
    configuration_codec::{ConfigurationValue, ConfigurationValues},
    firmware, routed_payload, routed_scheduler_payload, scheduler,
};

const GET_APPCONF: u8 = 17;
const SET_CHUCK_DATA: u8 = 35;
const BALANCE_MAX_AGE_MS: u64 = 250;
const HOLD_MAX_BALANCE_AGE_MS: u64 = 500;
// Byte zero of the response is the command. The offset includes the four-byte
// app configuration signature and is the same in the audited serializers.
const CHUCK_CONTROL_TYPE_OFFSET: usize = 144;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Availability {
    ConfigurationRequired,
    MotorOutputUnavailable,
    Unavailable,
    NotBalancing,
    WaitingForTelemetry,
    Ready,
}

#[derive(Clone, Copy, Eq, PartialEq)]
pub(super) enum MotorOutput {
    Unchecked,
    Pending,
    Disabled,
    Unverified,
}

#[derive(Clone, Copy)]
pub(super) struct AppConfigLayout {
    signature: u32,
    length: usize,
}

impl AppConfigLayout {
    pub(super) fn for_firmware(identity: &firmware::FirmwareIdentity) -> Option<Self> {
        let (signature, length) = match (identity.major, identity.minor) {
            (6, 2) => (0x1d00_3a2c, 494),
            (6, 5 | 6) => (0x7d21_7eb8, 279),
            (7, 0) => (0x8e19_5e93, 285),
            _ => return None,
        };
        Some(Self { signature, length })
    }

    pub(super) fn chuck_disabled(self, payload: &[u8]) -> bool {
        payload.len() == self.length
            && payload[0] == GET_APPCONF
            && payload[1..5] == self.signature.to_be_bytes()
            && payload[CHUCK_CONTROL_TYPE_OFFSET] == 0
    }
}

pub(super) fn app_config_layout(
    version: compatibility::WireVersion,
    firmware: &firmware::FirmwareIdentity,
) -> Option<AppConfigLayout> {
    // General compatibility admits future stable patches. Tilt uses only
    // source releases whose UART-to-motor guard has been audited.
    if !compatibility::COMPATIBILITY_ENTRIES
        .iter()
        .any(|entry| entry.wire == version)
    {
        return None;
    }
    AppConfigLayout::for_firmware(firmware)
}

fn refloat_uart_tilt_configured(
    values: &ConfigurationValues,
    version: compatibility::WireVersion,
) -> bool {
    use ConfigurationValue::{Decimal, Integer};

    let motor_limit = match (version.major, version.minor) {
        (1, 0..=2) => "remote_throttle_current_max",
        (1, 3) => "remote.max_move_speed",
        _ => return false,
    };
    let get = |key| {
        values
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value)
    };
    matches!(get("inputtilt_remote_type"), Some(Integer(1)))
        && matches!(get(motor_limit), Some(Integer(0) | Decimal(0.0)))
        && matches!(get("inputtilt_angle_limit"), Some(Decimal(angle)) if *angle > 0.0 && *angle < 30.0)
}

pub(super) fn read_config(
    route: scheduler::Route,
    generation: scheduler::Generation,
) -> Result<scheduler::RequestFacts, CoordinatorError> {
    Ok(scheduler::RequestFacts {
        payload: routed_scheduler_payload(route, &[GET_APPCONF])?,
        expected_response: scheduler::ExpectedResponse {
            command: GET_APPCONF,
            refloat_command: None,
        },
        priority: scheduler::Priority::Auxiliary,
        context: scheduler::RequestContext::RemoteTiltConfiguration(route),
        timeout_ms: CAN_PROBE_TIMEOUT_MS,
        generation,
        expects_response: true,
    })
}

impl ConnectionApplicationCoordinator {
    pub(super) fn refloat_uart_tilt_configured(&self) -> bool {
        self.configuration
            .settled_current()
            .zip(self.refloat_version)
            .is_some_and(|(current, version)| {
                refloat_uart_tilt_configured(&current.values, version)
            })
    }

    pub fn remote_tilt_availability(&self, now_ms: u64) -> Option<Availability> {
        if self.phase != Phase::Ready || self.remote_tilt_app_config.is_none() {
            return None;
        }
        if self.configuration.settled_current().is_none() {
            return Some(Availability::Unavailable);
        }
        if !self.refloat_uart_tilt_configured() {
            return Some(Availability::ConfigurationRequired);
        }
        match self.remote_tilt_motor_output {
            MotorOutput::Unchecked | MotorOutput::Pending => {
                return Some(Availability::Unavailable);
            }
            MotorOutput::Unverified => return Some(Availability::MotorOutputUnavailable),
            MotorOutput::Disabled => {}
        }
        let controls = self.mutations.snapshot().controls?;
        let balancing = controls.package_enabled == Some(true)
            && controls.flywheel_enabled == Some(false)
            && self.remote_tilt_balancing
            && self.require_inactive_imu_timeout(now_ms).is_ok();
        let age = self.last_telemetry_ms.map(|at| now_ms.saturating_sub(at));
        Some(balancing_availability(balancing, age))
    }

    pub fn remote_tilt_payload(&self, input: i8, now_ms: u64) -> Option<Vec<u8>> {
        let available = self.remote_tilt_availability(now_ms)?;
        if !(available == Availability::Ready
            || (input == 0
                && matches!(
                    available,
                    Availability::NotBalancing | Availability::WaitingForTelemetry
                )))
        {
            return None;
        }
        let route = self.discovery.snapshot().route?;
        routed_payload(route, &joystick_payload(input)?).ok()
    }
}

fn balancing_availability(balancing: bool, age: Option<u64>) -> Availability {
    match (balancing, age) {
        (true, Some(0..=BALANCE_MAX_AGE_MS)) => Availability::Ready,
        (true, Some(0..=HOLD_MAX_BALANCE_AGE_MS)) => Availability::WaitingForTelemetry,
        _ => Availability::NotBalancing,
    }
}

fn joystick_payload(input: i8) -> Option<[u8; 13]> {
    if !(-100..=100).contains(&input) {
        return None;
    }
    // Match Float Control's LispBM mapping from normalized input to Nunchuk Y.
    let y = ((i16::from(input) + 100) * 128 / 100).min(255) as u8;
    Some([SET_CHUCK_DATA, 128, y, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stale_balancing_pauses_before_expiry_and_disengagement_cancels_immediately() {
        assert_eq!(balancing_availability(true, Some(250)), Availability::Ready);
        assert_eq!(
            balancing_availability(true, Some(251)),
            Availability::WaitingForTelemetry
        );
        assert_eq!(
            balancing_availability(true, Some(500)),
            Availability::WaitingForTelemetry
        );
        assert_eq!(
            balancing_availability(true, Some(501)),
            Availability::NotBalancing
        );
        assert_eq!(
            balancing_availability(false, Some(251)),
            Availability::NotBalancing
        );
    }

    #[test]
    fn fixed_joystick_packet_preserves_center_and_routes_to_selected_controller() {
        assert_eq!(joystick_payload(-101), None);
        assert_eq!(joystick_payload(101), None);
        assert_eq!(joystick_payload(-100).unwrap()[2], 0);
        assert_eq!(joystick_payload(100).unwrap()[2], 255);
        let full_packet = [35, 128, 128, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];
        assert_eq!(
            routed_scheduler_payload(scheduler::Route::Direct, &joystick_payload(0).unwrap())
                .unwrap(),
            full_packet
        );
        assert_eq!(
            routed_scheduler_payload(scheduler::Route::Can(42), &joystick_payload(0).unwrap())
                .unwrap(),
            [34, 42].into_iter().chain(full_packet).collect::<Vec<_>>()
        );
    }

    #[test]
    fn app_configuration_requires_the_matching_layout_and_disabled_output() {
        for (layout, signature, length) in [
            (
                AppConfigLayout {
                    signature: 0x1d00_3a2c,
                    length: 494,
                },
                [0x1d, 0x00, 0x3a, 0x2c],
                494,
            ),
            (
                AppConfigLayout {
                    signature: 2_099_347_128,
                    length: 279,
                },
                [0x7d, 0x21, 0x7e, 0xb8],
                279,
            ),
            (
                AppConfigLayout {
                    signature: 2_384_027_283,
                    length: 285,
                },
                [0x8e, 0x19, 0x5e, 0x93],
                285,
            ),
        ] {
            let mut payload = vec![0; length];
            payload[0] = 17;
            payload[1..5].copy_from_slice(&signature);
            assert!(layout.chuck_disabled(&payload));
            payload[144] = 1;
            assert!(!layout.chuck_disabled(&payload));
            payload[144] = 0;
            assert!(!layout.chuck_disabled(&payload[..length - 1]));
            payload[1] ^= 1;
            assert!(!layout.chuck_disabled(&payload));
        }
    }

    #[test]
    fn each_refloat_family_requires_its_own_zero_motor_limit() {
        use ConfigurationValue::{Decimal, Integer};

        for entry in compatibility::COMPATIBILITY_ENTRIES {
            let (field, other, zero) = if entry.wire.minor < 3 {
                (
                    "remote_throttle_current_max",
                    "remote.max_move_speed",
                    Decimal(0.0),
                )
            } else {
                (
                    "remote.max_move_speed",
                    "remote_throttle_current_max",
                    Integer(0),
                )
            };
            let mut values = vec![
                ("inputtilt_remote_type".to_owned(), Integer(1)),
                ("inputtilt_angle_limit".to_owned(), Decimal(10.0)),
                (field.to_owned(), zero),
            ];
            assert!(
                refloat_uart_tilt_configured(&values, entry.wire),
                "{:?}",
                entry.wire
            );
            values[0].1 = Integer(2);
            assert!(!refloat_uart_tilt_configured(&values, entry.wire));
            values[0].1 = Integer(1);
            values[1].1 = Decimal(30.0);
            assert!(!refloat_uart_tilt_configured(&values, entry.wire));
            values[1].1 = Decimal(10.0);
            values[2].0 = other.to_owned();
            assert!(!refloat_uart_tilt_configured(&values, entry.wire));
            values[2] = (field.to_owned(), Decimal(1.0));
            assert!(!refloat_uart_tilt_configured(&values, entry.wire));
        }
    }
}
