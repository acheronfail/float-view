## RENAMED Requirements

- FROM: `### Requirement: Live-only BMS event semantics`
- TO: `### Requirement: Live BMS event semantics`

## MODIFIED Requirements

### Requirement: Live BMS event semantics

Every changed BMS status, route, candidate set, or successful complete BMS snapshot SHALL advance the application-state revision and publish the newest conflated `state.changed` snapshot. A poll SHALL NOT append a separate sample, affect ride counts, aggregates or continuity, or add snapshots to diagnostics. Saved board samples MAY include only the independent numeric readings specified below.

#### Scenario: Successful BMS poll

- **WHEN** a complete BMS response differs by observation time or value from authoritative state
- **THEN** the backend publishes it through a newer complete application snapshot without appending a session sample

#### Scenario: Slow frontend

- **WHEN** BMS polls produce state faster than the frontend consumes events
- **THEN** pending delivery converges on the newest complete bounded BMS snapshot without retaining an unbounded history

#### Scenario: Session export

- **WHEN** a session recorded while live BMS values were visible is reviewed, diagnosed, or exported
- **THEN** numeric readings follow the saved board rules and no raw snapshots, free-form status or device identifiers are added to history or exports

## ADDED Requirements

### Requirement: Optional independent BMS readings in saved board sessions

Saved board samples SHALL include numeric fields from the latest complete, attached BMS observation for the selected current route, aged zero to less than five seconds. The first committed sample for a reading SHALL preserve both signed currents, pack and charger voltages, BMS session and lifetime counters, charge and health fractions, available cell voltages, extrema, spread, balancing state and recognised charge status. Controller fields SHALL remain independent.

#### Scenario: Missing or unreliable readings

- **WHEN** no BMS qualifies, a poll fails, the observation expires, the route changes or the board reconnects
- **THEN** recording continues with absent BMS values until another qualifying reading arrives, without zero filling or backfilling
- **AND** a session without readings advertises no BMS extensions

#### Scenario: Independent cadence and limits

- **WHEN** multiple controller samples use the same fresh observation
- **THEN** all retain its age and the highest cell and circuitry temperatures, with up to 50 cell groups and 20 scalar fields recorded without displacing firmware extensions
- **AND** intervening rows omit repeated measurements without breaking their series, while actual gaps and recording boundaries still break continuity
- **AND** guests and standalone BMS connections produce no historical samples

#### Scenario: Read back after disconnect

- **WHEN** a saved ride is reviewed or exported
- **THEN** historical readings remain available in series, exact sample windows, portable session archives and CSV extensions without adding requirements to older logs
