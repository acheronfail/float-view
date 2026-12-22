//! Board deadlines in milliseconds, measured from dispatch. Poll intervals,
//! queueing allowances and BLE chunk watchdogs have separate owners.

// Discovery clips each attempt to the remaining identification window.
pub const IDENTIFICATION_MS: u64 = 10_000;
pub const FIRST_FIRMWARE_MS: u64 = 2_000;
pub const CAN_SCAN_MS: u64 = 10_000;

// Periodic telemetry and short, read-only probes.
pub const TELEMETRY_MS: u64 = 900;
pub const PROBE_MS: u64 = 1_000;

// Each phase gets a fresh deadline. Controls may confirm via telemetry.
pub const CONFIGURATION_MS: u64 = 3_000;
pub const CONTROL_MS: u64 = 3_000;
pub const CALIBRATION_MS: u64 = 2_000;
