# App Navigation Delta

## MODIFIED Requirements

### Requirement: Global settings destination

Settings SHALL contain application-wide preferences and app support tools grouped by purpose. Board-specific values MUST NOT be edited from Settings, and application-wide settings MUST NOT remain embedded in session browsing.

#### Scenario: Open global settings

- **WHEN** the user selects Settings
- **THEN** the frontend renders theme and accent colour controls above the labelled destinations for Units, Ride announcements, Ride recording, Connection & permissions, Data & backups, Help & diagnostics and About

#### Scenario: Native-owned option update

- **WHEN** the user changes a valid global option
- **THEN** the frontend sends a revision-checked settings patch and renders the backend-returned settings

### Requirement: Focused settings pages

Settings home SHALL show theme and accent colour controls inline and navigation rows with short descriptions for each category. Ride totals SHALL remain in Sessions. Each category destination SHALL have a titled page and a return to Settings, retaining in-memory landing-page position and keyboard focus. Licences SHALL return to About. Recreated frontends SHALL use the existing Settings checkpoint without extending the wire contract.

#### Scenario: Open and return

- **WHEN** a user opens a category with touch or keyboard and returns by header, native or browser back
- **THEN** Settings retains its position and keyboard users regain focus on the category link

#### Scenario: Frontend reconstruction

- **WHEN** a frontend is recreated from a saved Settings checkpoint
- **THEN** Settings home opens without replaying any preference edit or support action
