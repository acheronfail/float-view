## ADDED Requirements

### Requirement: Saved Remote tilt direction

The complete settings object SHALL include the boolean `remoteTiltDirectionReversed`. The value SHALL default to false when absent from existing settings and SHALL use revision-checked settings updates.

#### Scenario: Save slider direction

- **WHEN** the client submits a valid slider direction preference with the current settings revision
- **THEN** the backend persists the choice and publishes it in the complete settings snapshot

### Requirement: Remote tilt request validation

The authenticated `refloat.remoteTilt.input` operation SHALL require a lowercase UUID gesture identifier. Begin and update SHALL accept an integer UART input from -100 through 100, with positive input representing nose down under standard board configuration. End SHALL carry only the phase and gesture identifier. The backend SHALL reject malformed requests with `invalid_request` and valid requests on unsupported links with `invalid_state`.

#### Scenario: Request on an unsupported setup

- **WHEN** the client submits a valid tilt request on a link without verified stock UART tilt eligibility
- **THEN** the backend returns `invalid_state` without enqueueing a write
