## ADDED Requirements

### Requirement: Bounded historical riding clock

The authenticated `rideTime` query SHALL cover zero through the published snapshot's committed elapsed time. The response SHALL echo the request identity, range and snapshot and return sorted, disjoint `intervals` as elapsed-millisecond pairs. Only consecutive retained riding observations without a recording boundary SHALL advance the clock. Oversized reads SHALL fail without returning a partial clock.

#### Scenario: Riding observations and gaps

- **WHEN** riding observations are separated by idle samples or a recorded reconnection
- **THEN** the response includes intervals of observed riding on each side without including the stop or reconnection gap

#### Scenario: Published prefix

- **WHEN** a request uses a published snapshot and newer samples have arrived
- **THEN** the response excludes newer observations and respects history revision replacement
