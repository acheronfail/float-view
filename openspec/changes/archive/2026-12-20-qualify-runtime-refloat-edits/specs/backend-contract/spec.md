## MODIFIED Requirements

### Requirement: Small authoritative configuration availability

`ActiveConnection.refloatConfiguration` SHALL contain authoritative availability and exact schema identity. Bulk results SHALL remain request-scoped. The backend SHALL publish `tuneApplySupported` and `ridingTuneApplySupported` in complete monotonic snapshots. Limited connections SHALL report configuration write eligibility from their independently qualified protocol and SHALL NOT offer riding Tune application.

#### Scenario: Ready configuration

- **WHEN** schema validation and a qualifying fresh current read complete for a ready writable connection
- **THEN** the next authoritative snapshot reports ready and writable with matching version/signature and loaded current values

#### Scenario: Reconnecting connection

- **WHEN** the active device reconnects
- **THEN** configuration becomes loading and non-writable while retained bulk request results cannot authorize a write

#### Scenario: Editor-only permission

- **WHEN** only runtime serialization evidence qualifies an ordinary edit
- **THEN** the editor can become writable while both Tune application capabilities remain false and the UI explains the restriction
- **AND** failure to reproduce a valid current read leaves it readable with writes blocked by `unverifiedFirmware`

#### Scenario: Slow frontend

- **WHEN** telemetry snapshots continue while a schema page or value request is outstanding
- **THEN** authoritative state remains bounded and conflated without embedding or repeatedly delivering the bulk result

#### Scenario: Flywheel configuration contract

- **WHEN** authoritative package mode is flywheel
- **THEN** `read(current)`, `write`, and `tune.apply` return `invalid_state`, schema/default reads may remain available, and the summary reports no loaded authoritative current values

#### Scenario: Limited readable configuration

- **WHEN** a limited connection has a validated runtime schema and fresh normal-mode current values
- **THEN** if the limited write protocol is unqualified, the summary can be ready/current-loaded while writable and ridingTuneApplySupported remain false. `writeBlockReason` reports `unverifiedFirmware` when no discovery/loading/unavailable condition takes priority

#### Scenario: Backend-owned riding Tune capability

- **WHEN** the frontend considers riding Tune application or recreates its connection state
- **THEN** it consumes `ridingTuneApplySupported` and current authoritative safety state without its own release allowlist or version comparison
- **AND** a true capability does not bypass exact Tune identity, fresh revision or submission-time mutation checks

### Requirement: Preserved bounded configuration summary

The configuration summary SHALL retain bounded lifecycle, identity, loaded-value and pending-operation facts without embedding bulk data or acquiring protocol ownership in the frontend.

#### Scenario: Existing summary and lifecycle fields

- **WHEN** configuration state is projected
- **THEN** `ActiveConnection.refloatConfiguration` is null before Refloat discovery begins and otherwise contains only bounded status from `loading`, `ready`, or `unavailable`; writability; nullable exact package version until legacy schema identity resolves; nullable schema fingerprint and wire signature; current/default-loaded flags; boolean Tune and riding-Tune capabilities; nullable write-block reason; and nullable pending operation from `schema`, `readCurrent`, `readDefault`, `write`, or `applyTune`. It MUST NOT contain schema fields, raw XML, raw values, saved configurations, private controller identity, or cache keys. Entry into flywheel mode SHALL clear the current-loaded flag and writability without discarding validated schema/default availability; confirmed exit SHALL not restore them until a fresh current read succeeds. Availability and pending-operation changes SHALL publish newer complete authoritative snapshots, while bulk schema/value results remain request-scoped.
