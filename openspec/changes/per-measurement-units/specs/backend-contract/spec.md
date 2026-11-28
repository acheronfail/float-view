# Backend Contract Delta

## MODIFIED Requirements

### Requirement: Complete persisted settings shape

The mandatory `Settings` value SHALL contain `revision`, `idleProbeIntervalMs`, `idlePersistIntervalMs`, `ridingPersistIntervalMs`, `postRideTailMs`, `reconnectDurationMs`, `minimumSessionDistance`, `themePreference`, and `unitPreferences`. `minimumSessionDistance` SHALL be expressed in meters and default to `100`; `themePreference` SHALL accept exactly `system`, `light`, or `dark`; `automaticSessionLinkingEnabled`, `sessionLinkWindowMs`, and `rawPacketCaptureEnabled` MUST NOT remain in the contract or persisted settings payload.

#### Scenario: Default settings

- **WHEN** a backend creates current default settings
- **THEN** it returns the existing timing defaults with `minimumSessionDistance` equal to `100`, `themePreference` equal to `system`, all unit preferences equal to `metric`, and no linking or raw-packet fields

#### Scenario: Settings round trip

- **WHEN** the frontend updates a valid appearance, units, timing, or distance field at the current revision
- **THEN** every supported backend persists and returns the same complete settings shape at a newer revision

#### Scenario: Removed linking option

- **WHEN** a settings patch contains `automaticSessionLinkingEnabled` or `sessionLinkWindowMs`
- **THEN** every supported backend rejects the patch and leaves persisted settings unchanged

#### Scenario: Unknown settings field

- **WHEN** a settings patch contains `rawPacketCaptureEnabled` or another field outside the complete shape
- **THEN** every supported backend rejects the patch and leaves persisted settings unchanged

## ADDED Requirements

### Requirement: Complete unit preferences

`unitPreferences` SHALL contain exactly `speed`, `distance`, `elevation`, and `temperature`, each set to `metric` or `imperial`. New settings SHALL default to metric for all four. A patch containing this field SHALL provide all four choices.

#### Scenario: Preserve prior settings

- **WHEN** the backend reads supported stored or backed-up settings with the previous global unit preference
- **THEN** every measurement initially inherits that preference and authoritative state exposes the complete new shape

#### Scenario: Mixed unit settings round trip

- **WHEN** a current-revision patch supplies four valid unit choices
- **THEN** all four choices are persisted and exposed in authoritative snapshots across reopen or backup round trips

#### Scenario: Invalid unit update

- **WHEN** a patch uses the former global field or submits a missing, unknown or invalid unit choice
- **THEN** the backend rejects the entire patch and leaves settings unchanged
