## MODIFIED Requirements

### Requirement: Current Tune widget

Custom dashboards SHALL offer an optional Current Tune action showing the same status as the Live Tunes action and opening the same library when available.

#### Scenario: Widget navigation

- **WHEN** a rider activates Current Tune outside editing
- **THEN** Tunes opens without applying settings and closing returns directly to the dashboard

#### Scenario: Unavailable board

- **WHEN** Tunes cannot open
- **THEN** the widget remains in the layout and cannot activate

#### Scenario: Deferred settings

- **WHEN** a saved Current Tune widget is visible on a board awaiting configuration
- **THEN** the widget uses existing startup observations without requesting configuration
- **AND** missing observations show Unknown until a successful read
