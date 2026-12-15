## MODIFIED Requirements

### Requirement: Complete contract coverage

The canonical suite SHALL cover every mandatory WebSocket control method including standalone `session.list`, confirmed session deletion, and prune preview/start/cancel, session-data HTTP request kind, result shape, state event, stable error, authentication rule, ordering invariant, lifecycle behavior, persistence behavior, and resource bound visible to the frontend.

#### Scenario: Required scenario setup

- **WHEN** the suite prepares a required scenario
- **THEN** the scenario MUST create its prerequisite device, Board Profile, session, history revision, snapshot, cursor, prune job, or session-list page and MUST fail rather than silently skip its assertions when that state is absent. Historical assertions SHALL use `session.get` metadata plus `series`, `samples`, and `events`; `session.getDiagnostics`, embedded `SessionDetail`, and session-group assertions SHALL NOT remain.

#### Scenario: Contract operation added

- **WHEN** a new frontend-visible control method or session-data request kind is introduced
- **THEN** the change is incomplete until canonical success and relevant authentication, failure, cancellation, and bound scenarios cover it

#### Scenario: Backend drift

- **WHEN** a backend returns a structurally or behaviorally incompatible WebSocket or HTTP result
- **THEN** canonical conformance fails with the first actionable mismatch

#### Scenario: Missing scenario resource

- **WHEN** a success scenario requires a device, Board Profile, session, snapshot, cursor, or session-list page that setup did not create
- **THEN** canonical conformance fails with an actionable setup error instead of omitting the operation

#### Scenario: Standalone destructive product operations

- **WHEN** canonical conformance creates disposable standalone sessions
- **THEN** it exercises single/batch pruning and query/deletion coordination without creating or unlinking a session group
- **AND** confirmed deletion immediately removes the session from new reads, lists, board counts and visible storage totals, including on repeated deletion

### Requirement: Canonical SQLite storage and reader verification

Native verification SHALL create the shared current schema verbatim and SHALL inspect representative query plans and lifecycle behavior for both hosts.

#### Scenario: Verify native storage

- **WHEN** the native storage suite runs
- **THEN** it SHALL verify dedicated stable-column persistence, bounded extension decoding, field-presence discovery after late samples, marker/catalog publication order, in-process and restart reconciliation, history/prune metadata, incremental auto-vacuum, read-only WAL snapshots, writer non-obstruction, cancellability, two-read concurrency, cancellation-release and ordinary-completion target measurements, and reader coordination with deletion/export/pruning/recovery. Series and sample-page query plans MUST use an elapsed index without avoidable full-range sorting or temporary ordering.

#### Scenario: Requested stable columns only

- **WHEN** a long complete-catalog session is queried for two stable fields
- **THEN** the checked plan and result use only the ordering/snapshot columns and those dedicated numeric columns without decoding stable `detail_json`

#### Scenario: Active writer and cancelled reader

- **WHEN** a long historical reader is cancelled while an active session append becomes due
- **THEN** the append completes within its existing persistence bound and all reader transaction, connection, lease, reducer, and compression resources are released

#### Scenario: Delete with an open lease

- **WHEN** deletion races a completed-session query or export
- **THEN** existing readers finish safely, new readers are refused and source files disappear automatically after the last lease closes
- **AND** restart completes interrupted removal without restoring the deleted session

#### Scenario: Slow cancellation

- **WHEN** a loaded reference device exceeds the cancellation-release or ordinary-completion target
- **THEN** verification records stage/resource diagnostics while requiring the operation to remain cancellable and preventing stale publication or unsafe file mutation
