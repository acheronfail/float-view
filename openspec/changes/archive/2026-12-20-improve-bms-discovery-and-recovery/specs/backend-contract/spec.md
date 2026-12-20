## MODIFIED Requirements

### Requirement: Complete live BMS contract state

`ActiveConnection` SHALL contain one mandatory bounded `bms` value with status `discovering`, `not_found`, `unsupported`, `attached`, `unavailable` or `ambiguous`, nullable direct-or-CAN connection, at most 16 display-safe candidates and a nullable complete latest snapshot.

#### Scenario: BMS snapshot fields

- **WHEN** a snapshot is available
- **THEN** fixed platform-neutral fields cover observation time, voltages, currents, session counters, cell voltages and balancing, temperatures, humidity, state of charge and health, reported CAN ID, lifetime counters, pressure, data version and status

#### Scenario: Attached BMS

- **WHEN** the backend receives and completely decodes values directly from the selected VBMS
- **THEN** a newer authoritative state reports `attached`, the verified route, no ambiguity candidates, and one complete snapshot with bounded arrays

#### Scenario: Ambiguous BMS

- **WHEN** multiple unconfigured VBMS identities are detected
- **THEN** authoritative state reports `ambiguous`, a null selected connection and snapshot, and CAN-ID-sorted bounded candidates without private UUIDs

#### Scenario: Unavailable after a prior sample

- **WHEN** a previously attached VBMS exceeds its consecutive failure threshold
- **THEN** authoritative state reports `unavailable` while retaining the last snapshot and its original observation time

#### Scenario: Frontend recreation

- **WHEN** a disposable frontend reconnects during BMS discovery, ambiguity, attachment, unavailability, or controller reconnect
- **THEN** `state.get` supplies the complete current BMS value without another platform-specific request

#### Scenario: Unsupported firmware detected

- **WHEN** discovery reports `unsupported`
- **THEN** the connection and latest snapshot are null and candidates contain one to sixteen CAN-ID-sorted display-safe identities without UUIDs
