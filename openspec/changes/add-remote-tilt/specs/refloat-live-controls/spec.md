## MODIFIED Requirements

### Requirement: Exact audited Refloat control profiles

The backend and simulator SHALL use the exact audited Refloat product-control payloads and the audited stock UART Remote tilt input. Package enablement SHALL be a persistent configuration write. Command 35 SHALL remain a bounded alert read. Runtime tuning, recording, Handtest, combined Refloat Remote, RC-move and motor commands SHALL remain excluded.

#### Scenario: Known product control baseline

- **WHEN** the existing product controls are used on Refloat 1.0.0–1.0.1, 1.1.0–1.1.2, 1.2.0–1.2.3, 1.3.0 or 1.3.1-beta2
- **THEN** the backend retains the exact audited profile for that release

#### Scenario: Legacy lighting control

- **WHEN** LEDs or headlights are read or changed on an audited Refloat 1.0.x or 1.1.x package
- **THEN** the backend sends route-correct command 202 with the exact legacy mask shape and accepts only its bounded lighting-state response

#### Scenario: Stable lighting control

- **WHEN** LEDs or headlights are read or changed on an audited Refloat 1.2.x or 1.3.0 package
- **THEN** the backend sends route-correct command 20 with the exact stable mask shape and accepts only its bounded lighting-state response

#### Scenario: Package enablement

- **WHEN** an eligible user requests the opposite Refloat package enabled state
- **THEN** the backend sends command 12 with the corresponding disabled value and completes only after later release-selected telemetry confirms the requested package state

#### Scenario: Flywheel transition

- **WHEN** an eligible user requests flywheel on or off
- **THEN** the backend sends command 22 with the audited default calibration parameters and footpad abort enabled, and completes only after later release-selected telemetry confirms the requested package mode

#### Scenario: Version-limited fatal clearing

- **WHEN** an audited Refloat 1.2.x or 1.3.0 package has a clearable fatal latch and no active firmware fault
- **THEN** the backend sends command 36 value 1 and completes only after later telemetry reports that the latch is clear

#### Scenario: Audited beta2 controls

- **WHEN** exact 1.3.1-beta2 is ready on a direct or CAN route
- **THEN** the existing stable package, flywheel, lighting, and fatal-clear profiles apply without a beta-specific command implementation

#### Scenario: Excluded mutation

- **WHEN** any caller or fixture peer attempts a Refloat command outside the exact product-control and read allowlists, excluding the existing bounded command-35 alert read
- **THEN** no unsupported command is sent or simulated, board state is unchanged, and one bounded diagnostic is recorded

## ADDED Requirements

### Requirement: Stock UART Remote tilt

Remote tilt SHALL use the VESC virtual joystick input on audited configurations with UART tilt enabled and both VESC Nunchuk motor output and Refloat remote move disabled. The backend SHALL verify the configuration and require fresh normal balancing telemetry for held input. The firmware SHALL remain responsible for UART input and expiry.

#### Scenario: Audited version-specific settings

- **WHEN** an exact audited Refloat release runs on VESC 6.02, 6.05, 6.06 or 7.00
- **THEN** the backend checks the corresponding App Cfg layout and the Refloat release's move limit before admitting UART tilt

#### Scenario: Unsupported or unverified setup

- **WHEN** the selected controller's versions or current settings cannot establish the supported UART tilt configuration
- **THEN** the backend sends no virtual joystick input

#### Scenario: Shared UART state

- **WHEN** both a receiver and the app send UART remote input
- **THEN** the app leaves arbitration to the stock firmware and makes no receiver-priority assumption

### Requirement: Bounded Remote tilt dispatch

Remote tilt SHALL refresh at a default interval of 50 ms while authorized and held. It SHALL skip busy held ticks, expire a pending neutral before submission, cancel on foreground or client loss, and preserve riding telemetry priority. Release SHALL end the held gesture and give neutral the next eligible write slot.

#### Scenario: Congested transport

- **WHEN** a telemetry reply or BLE flow control delays transmission
- **THEN** older tilt input is replaced or expires, missed ticks do not accumulate, and the connection continues its ride polling

#### Scenario: Brief balancing telemetry gap

- **WHEN** a held gesture outlasts fresh balancing evidence and the last observation was normal balancing
- **THEN** the backend pauses non-neutral writes and retains the held gesture for a bounded grace period
- **AND** confirmed disengagement or expiry ends the gesture
