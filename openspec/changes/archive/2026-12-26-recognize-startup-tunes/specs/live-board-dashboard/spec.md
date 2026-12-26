## MODIFIED Requirements

### Requirement: Open deferred board settings

Live SHALL offer Tunes and Refloat settings when Refloat configuration is deferred. Both surfaces SHALL wait for full configuration admission before showing editable data or enabling application.

#### Scenario: First open

- **WHEN** the rider selects either entry with only read-only startup values
- **THEN** Tunes lists and highlights presets without board traffic, while settings, explicit refresh, review and capture can request configuration and permit retry

#### Scenario: Unrecognized settings

- **WHEN** Tunes or Refloat settings waits for a full download
- **THEN** the view indicates loading and shows accessible progress using accepted bytes once the total is known

### Requirement: Recognize current Tune

Live SHALL identify compatible saved Tunes matching all current portable settings without prior selection. The Tunes action SHALL show the matched name, Checking… during lookup, Custom after a complete comparison without matches or Unknown without reliable values. The library SHALL put matches first with an accent border and visible checkmark and Active label.

#### Scenario: Matching presets

- **WHEN** another app changed settings and the rider refreshes Tunes
- **THEN** a fresh read identifies every matching preset, even across library pages, and duplicate matches show a count in Live

#### Scenario: Connection or settings change

- **WHEN** the board disconnects, changes route, loses current values or an apply is uncertain
- **THEN** stale matches are withdrawn and late results cannot restore them
- **AND** a new successful comparison reflects board reads and saved Tune changes
