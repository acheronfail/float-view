## MODIFIED Requirements

### Requirement: Single installation-local preference

Settings SHALL expose nullable `autoConnectSavedDeviceId`, defaulting to null, through existing revision-checked atomic settings operations. A non-null value MUST identify an existing saved board with a local Bluetooth association. The preference SHALL persist locally and SHALL be excluded from board, session and app-data exports.

#### Scenario: Select replace and clear

- **WHEN** a current-revision settings patch selects an eligible board, replaces it with another eligible board, or clears the value
- **THEN** the returned settings and complete snapshots contain exactly that selection, including after process restart

#### Scenario: Invalid or failed update

- **WHEN** a patch selects an unknown board or one without a local association, uses a malformed value or stale revision, or fails persistence
- **THEN** it fails with the applicable existing structured error and leaves the whole patch unapplied
- **AND** unknown boards return `not_found`, missing local associations return `invalid_state`, malformed values return `invalid_request`, and stale revisions return `conflict`

#### Scenario: Selected board deletion

- **WHEN** deletion of the selected inactive board succeeds
- **THEN** its selection is atomically cleared and the settings revision advances in the published complete state
- **AND** rejected deletion or failure before board-removal commit does not clear the preference; cleanup failure after committed removal retains the cleared preference

#### Scenario: Import isolation

- **WHEN** a board, session or app-data archive is imported
- **THEN** the local auto-connect preference remains unchanged regardless of the preferences-import choice
- **AND** an imported board without a local association cannot be selected until local association is established
