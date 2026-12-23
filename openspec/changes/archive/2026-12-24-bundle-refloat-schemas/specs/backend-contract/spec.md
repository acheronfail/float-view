## MODIFIED Requirements

### Requirement: Deferred Refloat configuration availability

A Refloat summary MAY report `deferred` with or without a read-only Live layout. It SHALL withhold schema identity and write capabilities. Opening configuration SHALL obtain the validated schema and request fresh current values when eligible before returning an editor-ready summary. The operation SHALL be bounded and connection-scoped.

#### Scenario: Deferred open

- **WHEN** a client opens deferred configuration
- **THEN** the backend loads the schema and publishes the admitted summary or reports failure without supplying guessed editor data

#### Scenario: Disconnect during open

- **WHEN** the original connection is lost during the transfer
- **THEN** the operation cannot return another connection’s identity or settings

#### Scenario: Sequential download progress

- **WHEN** a Refloat schema download has a bounded total and accepted pages
- **THEN** summaries report accepted and total bytes for this operation only, clearing progress on completion, failure or disconnection
