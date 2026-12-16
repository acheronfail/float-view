## ADDED Requirements

### Requirement: Shared catalog ownership and coverage

Each shared product catalog SHALL have one authoritative definition. Consumers SHALL derive supported choices and validation from it. Coverage SHALL check completeness, uniqueness, bounds and stable identities without pinning incidental catalog counts. Independent protocol examples, storage fixtures and numerical reference cases SHALL remain independent.

#### Scenario: Add a supported choice

- **WHEN** a contributor adds a battery preset, cell profile, board colour, accent or dashboard widget
- **THEN** the relevant picker, service and development backend agree on its identity and constraints without editing a duplicate inventory or test count
- **AND** existing saved choices retain their meaning

#### Scenario: Rebuild after a data-only contribution

- **WHEN** a change edits only an embedded catalog
- **THEN** incremental native builds and CI caches account for the edit
- **AND** pull request checks exercise the same product scenarios against the development backend and shared service

#### Scenario: Record and query a field

- **WHEN** a stable numeric reading is recorded
- **THEN** recording, query admission and column selection use the same field definition
- **AND** unknown names cannot select arbitrary columns

#### Scenario: Interpret firmware faults

- **WHEN** different supported telemetry families report the same firmware fault code
- **THEN** they agree on its meaning and preserve existing handling of unknown codes
- **AND** the simulator can check the mapping independently

### Requirement: Settings and dashboard validation parity

The development backend and shared service SHALL apply identical recording and reconnect defaults, numeric limits and rejection rules. Dashboard validation SHALL require the declared value types and use the same accepted fields and bounds on both targets. Invalid patches SHALL preserve the previous revision and values.

#### Scenario: Clamp numeric settings

- **WHEN** a rider submits a riding persistence interval of 1 ms and a history gap of zero seconds
- **THEN** both targets return 50 ms and 0.1 seconds and accept null to restore automatic gap selection

#### Scenario: Reject invalid types

- **WHEN** a patch supplies a fractional probe interval or a single-element array for a dashboard visual, control, action or presentation
- **THEN** both targets reject the entire patch
