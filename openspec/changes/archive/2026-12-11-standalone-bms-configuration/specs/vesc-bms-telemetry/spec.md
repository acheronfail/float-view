# VESC BMS telemetry delta

## MODIFIED Requirements

### Requirement: Independent BMS lifecycle and read-only safety

BMS status SHALL be one of `discovering`, `not_found`, `attached`, `unavailable`, or `ambiguous`. A valid direct response in the current connection generation SHALL establish `attached`; identity alone MUST NOT. Reconnect SHALL revalidate BMS identity and liveness without controlling session continuity. BMS telemetry SHALL be read-only.

#### Scenario: Identity found before values

- **WHEN** a unique VBMS identity is detected but its first direct values request has not succeeded
- **THEN** BMS state remains non-attached and controller operation continues

#### Scenario: No BMS present

- **WHEN** bounded discovery completes without a VBMS identity
- **THEN** BMS status is `not_found` and the connection remains ready if controller requirements are satisfied

#### Scenario: Reconnect with missing BMS

- **WHEN** an active ride reconnects to the same controller but the prior BMS cannot be revalidated
- **THEN** the ride session resumes according to controller continuity while BMS status becomes unavailable and its last snapshot remains explicitly stale

#### Scenario: Active connection removed

- **WHEN** the active BLE device is explicitly disconnected, removed, or replaced
- **THEN** all live BMS candidates, route, status, and snapshot for that device are cleared

#### Scenario: Unsafe BMS request

- **WHEN** Float View polls an attached BMS or a standalone BMS without a user configuration request
- **THEN** BMS traffic is limited to identity, discovery, forwarding, and values-read commands required by telemetry

#### Scenario: Explicit standalone configuration

- **WHEN** a user requests a configuration operation on an admitted standalone BMS
- **THEN** the operation follows [VESC BMS configuration](../vesc-bms-configuration/spec.md) and remains independent of BMS polling state and ride-session continuity
- **AND** balance, reset, charge-control, bootloader, and firmware-write commands remain unavailable
