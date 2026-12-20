## MODIFIED Requirements

### Requirement: Authoritative active device kind

Every non-null active connection snapshot SHALL contain required `deviceKind` equal to `null` while the direct endpoint is not yet classified, `board` when a motor-controller route owns the board experience, or `bms` when an exact directly connected supported BMS owns a BMS-only experience. The value MUST be generation-scoped and MUST NOT be inferred by the frontend from display names, platform identifiers, firmware labels, nullable controller fields, or BMS status.

#### Scenario: Identification is pending

- **WHEN** a connection exists before direct firmware classification completes
- **THEN** its complete authoritative snapshot contains `deviceKind: null`

#### Scenario: Direct VBMS is classified

- **WHEN** the direct firmware identity matches the exact supported BMS catalog
- **THEN** the same generation publishes `deviceKind: bms` before or with BMS-only readiness

#### Scenario: Controller route is established

- **WHEN** a direct or CAN-routed motor controller becomes the selected board controller
- **THEN** the active connection publishes `deviceKind: board`

#### Scenario: Stale classification arrives

- **WHEN** firmware or polling work from an old generation completes after disconnect or reconnect
- **THEN** it cannot change the current active connection's device kind

### Requirement: Complete live BMS contract state

`ActiveConnection` SHALL contain one mandatory bounded `bms` value with status `discovering`, `not_found`, `unsupported`, `attached`, `unavailable` or `ambiguous`, nullable direct-or-CAN connection, at most 16 display-safe candidates and a nullable complete latest snapshot.

#### Scenario: BMS snapshot fields

- **WHEN** a snapshot is available
- **THEN** fixed platform-neutral fields cover observation time, voltages, currents, session counters, cell voltages and balancing, temperatures, humidity, state of charge and health, reported CAN ID, lifetime counters, pressure, data version and status

#### Scenario: Attached BMS

- **WHEN** the backend receives and completely decodes values directly from the selected BMS
- **THEN** a newer authoritative state reports `attached`, the verified route, no ambiguity candidates, and one complete snapshot with bounded arrays

#### Scenario: Ambiguous BMS

- **WHEN** multiple unconfigured BMS identities are detected
- **THEN** authoritative state reports `ambiguous`, a null selected connection and snapshot, and CAN-ID-sorted bounded candidates without private UUIDs

#### Scenario: Unavailable after a prior sample

- **WHEN** a previously attached BMS exceeds its consecutive failure threshold
- **THEN** authoritative state reports `unavailable` while retaining the last snapshot and its original observation time

#### Scenario: Frontend recreation

- **WHEN** a disposable frontend reconnects during BMS discovery, ambiguity, attachment, unavailability, or controller reconnect
- **THEN** `state.get` supplies the complete current BMS value without another platform-specific request

#### Scenario: Unsupported firmware detected

- **WHEN** discovery reports `unsupported`
- **THEN** the connection and latest snapshot are null and candidates contain one to sixteen CAN-ID-sorted display-safe identities without UUIDs

#### Scenario: Telemetry-only firmware

- **WHEN** the selected profile supports telemetry only
- **THEN** the backend SHALL include `telemetryOnly: true` for that selection and omit the flag otherwise
- **AND** `icTemperatureC`, `stateOfHealth` and `pressurePa` are null when the firmware has no such readings
