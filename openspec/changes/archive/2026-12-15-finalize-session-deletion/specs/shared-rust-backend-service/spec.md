## MODIFIED Requirements

### Requirement: Shared session catalog and recovery

The shared service SHALL own session creation, catalog summaries, keyset queries, close/retention, recovery, pending deletion and persisted maintenance coordination. The session commit marker SHALL remain authoritative across catalog/session failures. Recovery SHALL preserve supported schemas and formats; ordinary interruption MUST NOT invoke incompatible-schema deletion. Recovery SHALL be bounded, restartable and complete required reconciliation before exposing affected sessions.

#### Scenario: Catalog update fails after session commit

- **WHEN** a sample commits but the catalog summary update fails
- **THEN** no uncommitted boundary is published and the next permitted read or append reconciles the catalog from the durable marker without duplicating the sample

#### Scenario: Recover interrupted application work

- **WHEN** the process restarts with active-session metadata, a pending deletion or interrupted maintenance work
- **THEN** the service applies the existing recovery and retention rules using bounded scans, preserves committed history and resumes or terminates the persisted work deterministically

#### Scenario: Forget an active board

- **WHEN** a request attempts to forget the actively connected board
- **THEN** it fails without deleting its board, profile, routing metadata or session history

#### Scenario: Delete during a reader or export

- **WHEN** deletion races with a historical reader, export or maintenance lease
- **THEN** an exclusive maintenance lease blocks deletion. Otherwise the service durably hides the session, refreshes board totals immediately and lets existing readers and exports finish. The service automatically removes the files and catalog row after the last lease closes or on recovery, without a second visible deletion
