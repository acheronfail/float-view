## MODIFIED Requirements

### Requirement: Bounded BMS failure and contract assertions

Conformance SHALL cover maximum and excessive cell and temperature counts, invalid balancing flags, truncation at every variable section, non-finite values, CAN-ID mismatch, legacy and extended tails, status termination and bounds, response timeouts, candidate overflow, state-event bounds, privacy, and optional saved board readings.

#### Scenario: Malformed values table

- **WHEN** table-driven cases supply each malformed count, value, flag, route, or remainder
- **THEN** Apple and Android reject the same cases without publishing partial values or blocking controller work

#### Scenario: Maximum complete values

- **WHEN** a valid response contains 50 cells, 50 temperatures, and the maximum bounded extended status
- **THEN** both backends publish equivalent complete state within the contract message bound and the frontend renders it without an unbounded collection

#### Scenario: Live-only verification

- **WHEN** a standalone BMS publishes repeated observations
- **THEN** no session or historical telemetry is created

#### Scenario: Saved board verification

- **WHEN** multiple BMS snapshots occur during a ride followed by review, session export and deletion
- **THEN** conformance verifies independent BMS readings alongside controller data while live replacement, sample counts, aggregates and diagnostics remain independent of polling

#### Scenario: Privacy verification

- **WHEN** a VBMS identity contains a meaningful UUID
- **THEN** the captured discovery reply in the diagnostic ZIP matches the wire payload including its UUID. Canonical state, errors, ordinary logs and ride exports contain no UUID bytes or textual encoding
