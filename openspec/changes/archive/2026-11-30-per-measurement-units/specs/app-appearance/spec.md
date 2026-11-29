# Application Appearance Delta

## REMOVED Requirements

### Requirement: Persisted global unit preference

**Reason**: Riders can choose display units independently.
**Migration**: Each measurement initially inherits the previous global preference.

## ADDED Requirements

### Requirement: Independent unit selectors

Settings SHALL provide a Units category with independent Metric and Imperial selectors for speed, distance, elevation, and temperature. Choices SHALL use authoritative, revision-checked settings.

#### Scenario: Select mixed units

- **WHEN** a rider selects Imperial for speed and leaves the other selectors on Metric
- **THEN** only the speed selector changes and the choices survive frontend recreation

#### Scenario: Failed settings update

- **WHEN** the backend rejects a choice
- **THEN** the selectors reflect authoritative values and the page shows the update error

## MODIFIED Requirements

### Requirement: Consistent measurement presentation

Each preference SHALL apply to its measurement in live and recorded views, dashboard ranges, announcements, and native ride summaries where applicable. Metric and Imperial SHALL display speed in km/h or mph, distance in km or mi (or m or ft for short distances), elevation in m or ft, and temperature in °C or °F. Voltage, current, duty percentage, sample counts, time, and eRPM SHALL be independent of unit choices.

#### Scenario: Metric live and session views

- **WHEN** all four preferences are Metric
- **THEN** live and session measurements use their corresponding metric values and labels

#### Scenario: Imperial live and session views

- **WHEN** all four preferences are Imperial
- **THEN** live and session measurements use their corresponding imperial values and labels

#### Scenario: Preference changes

- **WHEN** an authoritative unit preference changes while a measurement view is rendered
- **THEN** the corresponding values and labels update without mutating or refetching the underlying measurements
- **AND** other measurements retain their own settings

#### Scenario: Native presentation

- **WHEN** speed announcements or native ride summaries display measurements
- **THEN** they use the respective speed, distance, and temperature choices

#### Scenario: Export under imperial presentation

- **WHEN** the user exports a session while imperial presentation is selected
- **THEN** native export semantics and canonical stored values remain unchanged
