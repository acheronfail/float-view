## MODIFIED Requirements

### Requirement: Open deferred board settings

Live SHALL offer Tunes and Refloat settings when Refloat configuration is deferred. Both surfaces SHALL wait for full configuration admission before showing editable data or enabling application.

#### Scenario: First open

- **WHEN** the rider selects either entry with only read-only startup values
- **THEN** Tunes lists and highlights presets without board traffic, while settings, review and capture can request configuration and permit retry

#### Scenario: Unrecognized settings

- **WHEN** Tunes or Refloat settings waits for a full download
- **THEN** the view indicates loading and shows accessible progress using accepted bytes once the total is known

#### Scenario: Refresh from Tunes

- **WHEN** the rider selects Refresh
- **THEN** the library checks current settings without opening the editor or downloading configuration, updates matches on success and offers a read-only retry without stale indicators on failure
