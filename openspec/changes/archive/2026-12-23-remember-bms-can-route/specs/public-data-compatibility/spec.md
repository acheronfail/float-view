## ADDED Requirements

### Requirement: Supported BMS hint upgrade

Marker 105 SHALL add private per-board BMS route storage while preserving supported data from markers 100 through 104, including existing controller hints, maintenance progress, recordings and portable archive formats.

#### Scenario: Interrupted catalog publication

- **WHEN** an older supported marker remains after a committed upgrade
- **THEN** startup validates the committed catalog and completes publication without replaying previous upgrades or deleting supported data

#### Scenario: Unexpected schema

- **WHEN** an older catalog has an unrecognized shape
- **THEN** refuse the upgrade and preserve the existing data and marker
