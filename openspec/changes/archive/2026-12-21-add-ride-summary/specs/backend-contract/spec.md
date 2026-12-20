## ADDED Requirements

### Requirement: Snapshot ride statistics

The authenticated `rideStats` session-data query SHALL cover zero through the published elapsed boundary and echo the session, snapshot and range. It SHALL return a fixed set of nullable numbers from at most one million retained samples, respect cancellation and reject oversized or stale reads without partial results.

#### Scenario: Riding speed and power

- **WHEN** telemetry includes idle periods, recording boundaries or missing readings
- **THEN** average speed uses time-weighted absolute speed only between adjacent riding samples with both speeds and no recording boundary
- **AND** peak draw and recovery report nonnegative magnitudes of the largest positive and most negative power, computed from same-sample pack voltage and battery current

#### Scenario: Endpoints and totals

- **WHEN** a session has partial telemetry or counter resets
- **THEN** statistics use first and last available battery estimates and pack voltages, minimum pack voltage, peak controller and motor temperatures and recorded increases under the session energy chart rules
- **AND** missing measurements remain unavailable and zero readings remain distinguishable
