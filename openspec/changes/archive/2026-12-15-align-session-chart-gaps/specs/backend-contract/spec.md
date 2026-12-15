## MODIFIED Requirements

### Requirement: Exact samples and pageable transition events

A `samples` window query SHALL return chronological exact retained source rows for requested fields in keyset pages of at most 2,000 with explicit continuation state. An `events` query SHALL return chronological committed transitions for an elapsed range in keyset pages of at most 500.

#### Scenario: Continuation keys

- **WHEN** paging samples or events
- **THEN** opaque bounded versioned cursors bind session, history revision, snapshot, range and last `(elapsedMs, sequence)` key so all results remain reachable without duplication or cross-request replay

#### Scenario: Dense diagnostic window

- **WHEN** a valid retained-source range contains more than 2,000 committed rows
- **THEN** the first page reports continuation and subsequent cursors reach the remaining rows without silently truncating or loading the complete range

#### Scenario: Invalid cursor replay

- **WHEN** a sample or event cursor is reused with another session, snapshot, or elapsed range
- **THEN** the backend rejects it with bounded `invalid_request` semantics before returning data

#### Scenario: Automatic gaps in exact samples

- **WHEN** a client reads a window of exact samples
- **THEN** each row's `automaticGapAfter` flag SHALL indicate whether the next retained row in that window exceeds the [derived recording gap](#scenario-derived-recording-gap), even across a page boundary
- **AND** the final row of the window SHALL report false, independently of the configured threshold
