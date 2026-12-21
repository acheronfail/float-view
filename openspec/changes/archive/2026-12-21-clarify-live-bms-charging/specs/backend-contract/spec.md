## ADDED Requirements

### Requirement: Independent above-profile cell indication

ActiveConnection SHALL include nullable bmsHighCell. For a ready board with a valid battery profile and fresh attached route-matched BMS reading with matching series count, the service SHALL identify the highest measured cell strictly above the profile's zero-current full cell voltage by one-based number. Otherwise it SHALL return null. Controller batteryWarning, faults, estimation and speech SHALL remain independent.

#### Scenario: High cell and controller warning

- **WHEN** cell 19 alone exceeds the profile reference and a controller warning is active
- **THEN** the snapshot identifies 19 and preserves the controller warning even while charging

#### Scenario: Reference unavailable or reading expired

- **WHEN** the profile is missing or conflicting, count differs, the route changes, or the observation is future-dated or at least five seconds old
- **THEN** no cell indication is inferred or retained
