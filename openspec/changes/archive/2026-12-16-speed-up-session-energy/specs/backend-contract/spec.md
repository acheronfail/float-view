## MODIFIED Requirements

### Requirement: Resolution-aware historical series

A `series` query SHALL select one published sample boundary and history revision, inclusive elapsed range, ordered unique field list, target bucket count, and the nullable persisted history-gap threshold captured by the frontend. Bucket arithmetic SHALL assign each endpoint deterministically without overflow. Returned segments SHALL join selected observations only within one unchanged generation.

#### Scenario: Per-field reduction

- **WHEN** scanning samples in `(elapsedMs, sequence)` order
- **THEN** each non-empty bucket returns the first, minimum, maximum and last non-null observations per field in source order, deduplicated to at most four
- **AND** a missing or null raw observation advances that field's continuity generation

#### Scenario: Four-hour overview

- **WHEN** a 150,000-sample session is queried across its full elapsed range for a 400-pixel chart
- **THEN** each requested field returns at most 1,600 ordered observations regardless of raw sample count

#### Scenario: Narrow spike and voltage sag

- **WHEN** a bucket contains a short positive spike and a short lower value between its first and last observations
- **THEN** both extrema retain their original elapsed time and sequence position rather than being replaced by an average

#### Scenario: Alternating missing observations

- **WHEN** valid and null values alternate repeatedly within one bucket
- **THEN** the response remains within four selected observations and no returned segment instructs the chart to bridge a raw null run

#### Scenario: Configured recording gap

- **WHEN** adjacent non-null rows are farther apart than the configured threshold in seconds
- **THEN** every requested field starts a new continuity segment at the later row

#### Scenario: Derived recording gap

- **WHEN** no threshold is configured and a gap is compared for a lossless or pruned ride phase
- **THEN** the threshold is `max(1 second, 3 × session-captured expected persistence interval for the preceding ride phase, 3 × retained history resolution)`, with zero retained resolution for unpruned history
- **AND** exceeding this threshold advances continuity for every field

#### Scenario: Field minimization

- **WHEN** a query requests two fields from a session containing the complete stable catalog and extensions
- **THEN** storage reads only those fields, ordering and snapshot columns and the phase needed to derive gaps internally
- **AND** the response omits phase unless requested and contains no unrequested telemetry

#### Scenario: Cumulative session energy

- **WHEN** a series request supplies `energyIntervals` as inclusive start, end and bucket count triples with one or both recorded watt-hour counters in drawn then recovered order
- **THEN** the service derives [session totals](../session-telemetry-review/spec.md#requirement-session-energy-chart) before reduction and includes net energy when both counters are present
- **AND** it returns at most one reset marker per bucket in `energyResets`, breaks lines between intervals and leaves ordinary series and exact sample queries unchanged
- **AND** it rejects unordered, overlapping or out-of-range intervals, more than 128 intervals, or interval bucket counts that are zero or do not sum to the requested bucket budget

#### Scenario: Reuse validated history

- **WHEN** a reader reuses integrity checks or cumulative readings
- **THEN** reuse is bounded to unchanged source data, and derived values respect the requested published boundary
- **AND** a replaced or modified database or write-ahead log requires fresh validation before reuse, and invalid readings never authorize a write or reset
