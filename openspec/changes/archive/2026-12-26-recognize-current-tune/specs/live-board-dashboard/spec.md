## ADDED Requirements

### Requirement: Recognize current Tune

Live SHALL identify compatible saved Tunes matching all current portable settings without prior selection. The Tunes action SHALL show the matched name, Checking… during lookup, Custom after a complete comparison without matches or Unknown without reliable values. The library SHALL put matches first with an accent border and visible checkmark and Active label.

#### Scenario: Matching presets

- **WHEN** opening Tunes after another app changed settings
- **THEN** a fresh read identifies every matching preset, even across library pages, and duplicate matches show a count in Live

#### Scenario: Connection or settings change

- **WHEN** the board disconnects, changes route, loses current values or an apply is uncertain
- **THEN** stale matches are withdrawn and late results cannot restore them
- **AND** a new successful comparison reflects board reads and saved Tune changes
