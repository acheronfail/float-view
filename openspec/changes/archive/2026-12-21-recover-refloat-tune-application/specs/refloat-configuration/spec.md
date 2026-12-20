## ADDED Requirements

### Requirement: Resolve uncertain Tune application

Confirmation SHALL tolerate either ordering of the fresh read reply and its settled state update. It SHALL remain busy for a bounded wait and apply at most once after all existing review and write checks pass. Loss of current values SHALL suppress Active status and offer a read-only check separately from connection replacement.

#### Scenario: Refresh still pending

- **WHEN** the fresh read succeeds before its pending indication clears
- **THEN** confirmation waits for settlement and rechecks eligibility or explains a timeout without writing
- **AND** leaving the view or changing connection, route or configuration identity prevents a deferred write

#### Scenario: Unconfirmed write

- **WHEN** application cannot be confirmed
- **THEN** the dialog and the list after dismissal offer Check board with no stale Active indication
- **AND** a fresh read marks the requested or previous Tune Active only if it matches, or neither if both differ

#### Scenario: Recover without writing

- **WHEN** a preview, confirmation or recovery read fails
- **THEN** a retry only reads and shows the current comparison or a confirmed match
- **AND** any further write requires a new explicit confirmation
