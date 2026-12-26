## ADDED Requirements

### Requirement: Shared compact widgets

The normal and custom dashboards SHALL share the catalogue, compact display and action behavior for compatible widgets. Both pickers SHALL use the same searchable grouped choices. Existing slot keys, independent layouts and defaults SHALL remain valid.

#### Scenario: Select a normal slot

- **WHEN** a rider configures any normal slot
- **THEN** the picker offers Empty, all numeric readings, lighting and compatible compact actions exactly once, preserving current selection, preview and retry on save failure
- **AND** it excludes ride markers, combined visuals and advanced presentations

#### Scenario: Configure a custom dashboard

- **WHEN** a rider adds a widget in Custom View
- **THEN** the full catalogue and presentation options remain available and holding a widget edits the dashboard without activating it

#### Scenario: Preview controls

- **WHEN** a rider previews the layout in either view
- **THEN** examples remain isolated from board commands and Tune navigation
