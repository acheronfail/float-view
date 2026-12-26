## ADDED Requirements

### Requirement: Refresh Tune observation

`refloat.tune.refresh` SHALL accept empty parameters and confirm success only after one eligible current-settings read on the active connection and route. It SHALL use the startup decoder when deferred or the admitted decoder when available, without schema requests, defaults, writes, implicit retries or new editor authority.

#### Scenario: Refresh an observed Tune

- **WHEN** a rider refreshes a deferred board with a supported layout
- **THEN** a new read supplies the observed Tune filter while schema identity remains unavailable

#### Scenario: Unsuccessful refresh

- **WHEN** current settings are prohibited, unavailable, stale, undecodable or interrupted
- **THEN** the request fails without treating previous or late values as a successful refresh or downloading the schema
