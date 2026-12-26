## ADDED Requirements

### Requirement: Local Tune capture

The service SHALL provide `refloat.tune.preview` for bounded pages of portable values and display fields and `refloat.tune.capture` for Save and Overwrite. Both SHALL require the current observation ID. Rust SHALL derive stored values and identity locally without editor authority or board traffic.

#### Scenario: Overwrite a compatible Tune

- **WHEN** the observation and saved revision still match the comparison
- **THEN** capture replaces portable values while preserving the saved identity, name and description

#### Scenario: Invalid source

- **WHEN** the observation is ineligible or superseded, or the target is incompatible or stale
- **THEN** capture fails without modifying the library or requesting configuration
