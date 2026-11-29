# Spec Delta

## MODIFIED Requirements

### Requirement: Saved board battery estimation controls

The board editor and battery modal SHALL share a Basic/Advanced segmented control and revisioned saves. Basic SHALL offer searchable presets and summarize configured values. Advanced SHALL provide bounded cell profile, S/P counts, optional pack capacity, and display-empty voltage. It SHALL explain that the 3.0 V default and overrides affect the displayed estimate only. Both modes SHALL support keyboard and primary-pointer operation and retain saved settings across view recreation.

#### Scenario: Configure a saved board

- **WHEN** the user selects P45B, valid pack counts, and a valid empty voltage
- **THEN** the configuration is saved through the existing profile request and both live views use the resulting shared estimate

#### Scenario: Keyboard and touch configuration

- **WHEN** the user activates or changes an estimation control with keyboard or primary touch input
- **THEN** the intended interaction occurs once without duplicate saves caused by synthesized clicks

#### Scenario: Generic profile and incomplete setup

- **WHEN** a preset lacks a dedicated curve
- **THEN** Basic applies its generic curve without displaying approximation wording, a missing-curve warning or extra confirmation
- **WHEN** estimation configuration is incomplete
- **THEN** the contextual live battery setup warning remains distinct from general profile completeness, and unrelated board operations remain available

## ADDED Requirements

### Requirement: Search and browse battery presets

Basic SHALL group presets by manufacturer and show each pack's cell, series and parallel counts, and nominal capacity when available. Search SHALL filter by manufacturer, pack name, cell, or S/P counts and leave configuration unchanged until explicit selection. The custom option SHALL remain available before and after filtering.

#### Scenario: Find a particular pack variant

- **WHEN** a rider searches for `19s2p rs50`
- **THEN** the list shows matching manufacturer groups and specifications
- **AND** explicit activation applies the chosen preset through the existing save path

#### Scenario: No matching preset

- **WHEN** search finds no match
- **THEN** Basic displays an empty state and offers Custom / not listed, which opens Advanced without saving a preset
