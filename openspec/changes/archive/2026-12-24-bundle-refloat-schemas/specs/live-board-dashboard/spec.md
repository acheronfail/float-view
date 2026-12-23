## MODIFIED Requirements

### Requirement: Open deferred board settings

Live SHALL offer Tunes and Refloat settings when Refloat configuration is deferred. Both surfaces SHALL wait for full configuration admission before showing editable data or enabling application.

#### Scenario: First open

- **WHEN** the rider selects either entry with only read-only startup values
- **THEN** the app opens the selected surface, shows loading during retrieval and permits retry after a failed load

#### Scenario: Unrecognized settings

- **WHEN** Tunes or Refloat settings waits for a full download
- **THEN** the view indicates loading and shows accessible progress using accepted bytes once the total is known
