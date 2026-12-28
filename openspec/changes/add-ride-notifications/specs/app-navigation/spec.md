## MODIFIED Requirements

### Requirement: Global settings destination

Settings SHALL contain application-wide preferences and app support tools grouped by purpose. Board-specific values MUST NOT be edited from Settings, and application-wide settings MUST NOT remain embedded in session browsing.

#### Scenario: Open global settings

- **WHEN** the user selects Settings
- **THEN** the frontend renders theme and accent colour controls above the labelled destinations for Units, Ride alerts, Ride recording, Connection & permissions, Data & backups, Help & diagnostics and About

#### Scenario: Native-owned option update

- **WHEN** the user changes a valid global option
- **THEN** the frontend sends a revision-checked settings patch and renders the backend-returned settings
