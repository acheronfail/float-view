## ADDED Requirements

### Requirement: Refloat write deadline and recovery ordering

The service SHALL withdraw a queued Refloat configuration write, including a Tune, at its operation deadline. Expiry SHALL NOT replay a write or interrupt verification of an already dispatched write. An unconfirmed Tune SHALL allow a bounded wait for its own pending write indication to clear before the automatic recovery read.

#### Scenario: Discovery blocks a write

- **WHEN** a write reaches its deadline before dispatch and discovery subsequently completes
- **THEN** no expired write reaches the board and later operations can proceed

#### Scenario: Failure precedes the settled snapshot

- **WHEN** the failure reply arrives while the review still sees its write pending and it clears within the wait
- **THEN** the same eligible review requests a single fresh read without sending another write

#### Scenario: Settlement cannot be established

- **WHEN** the wait expires, competing work intervenes, the review closes or its target changes
- **THEN** no delayed automatic check runs and further writes require explicit confirmation
