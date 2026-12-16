## MODIFIED Requirements

### Requirement: Irreversible bounded ride pruning

The backend SHALL support cancellable preview and execution for one completed ride or a frozen batch. Only one maintenance job SHALL run at once. Preview SHALL process rides sequentially within the historical reader limit and return only bounded aggregate counts. Execution SHALL process rides sequentially with per-ride atomic commits. Cancellation after commit SHALL reconcile and count that ride before stopping.

#### Scenario: Retain representative source rows

- **WHEN** a ride is pruned
- **THEN** pruning SHALL use elapsed-zero-aligned whole-second buckets and retain only real source rows: session endpoints, the first non-null source for each recorded numeric field, both sides of observed riding-phase boundaries, event source samples, deterministic summary-maximum source samples, and at most eight additional rows per bucket selected as bucket endpoints then by deterministic maximum coverage of ordered per-field minimum/maximum roles. Equal summary maxima SHALL protect the earliest `(elapsedMs, sequence)` source. Selection SHALL stream with memory bounded by field count and one bucket and SHALL use bounded-lifecycle file-backed SQLite staging proportional to retained sequences rather than raw history. It SHALL never prune an active or deleting ride. Re-pruning SHALL require a strictly coarser integer-multiple resolution. Each ride SHALL commit or roll back atomically, preserve recorded count, available-field metadata, summaries, transitions, and elapsed coverage, update stored count/policy, and increment history revision.

#### Scenario: Preview one ride

- **WHEN** a valid completed ride and 1-through-300-second target resolution are previewed
- **THEN** the backend returns a cancellable read-only estimate of retained rows and approximate reclaimable bytes without changing history revision or storage

#### Scenario: Prune one ride

- **WHEN** pruning a completed ride commits successfully
- **THEN** only deterministically retained source rows remain, protected evidence and original summaries/events remain reachable, stored count decreases or remains equal, and all older snapshots conflict with the newer history revision

#### Scenario: Batch cancellation

- **WHEN** the user cancels an all-rides prune after some rides commit and while another ride is being processed
- **THEN** completed rides remain pruned, the current ride rolls back unless already committed, later rides remain unchanged, and bounded application state reports the terminal progress

#### Scenario: Invalid re-prune

- **WHEN** a previously pruned ride is requested at an equal, finer, non-multiple, or misaligned resolution
- **THEN** a single-ride request is rejected and a batch request reports that ride as skipped without changing its revision

#### Scenario: Pruned export

- **WHEN** a pruned ride is exported or exact samples are queried
- **THEN** only retained exact source rows are returned and pruning policy plus recorded-versus-stored counts disclose that the original lossless stream is unavailable

## ADDED Requirements

### Requirement: Preview determines batch membership

Prune all SHALL freeze completed, non-deleting rides at preview time, including during active or paused recording. Confirmation through `session.prune.start` SHALL require the latest successful all-ride preview's `previewOperationId` and matching resolution. The service SHALL exclude later additions, skip deletions and reject stale history without expanding the batch.

#### Scenario: New history during review or execution

- **WHEN** another ride finishes or is imported after preview begins
- **THEN** neither preview nor confirmed pruning includes it, even after restart or reuse of a deleted recording identity

#### Scenario: Superseded estimate

- **WHEN** the preview is absent, replaced, already used, unsuccessful or mismatched, or a remaining ride's history changed before confirmation
- **THEN** confirmation fails without pruning and the user can request a fresh preview

### Requirement: Explicit batch restart decision

After process restart an unfinished confirmed batch SHALL publish `awaitingResume` and wait for `session.prune.resume` or `session.prune.cancel` with its operation ID. The shared UI SHALL ask whether to resume or stop, explaining that committed changes remain. Neither choice SHALL run automatically.

#### Scenario: Resume or stop

- **WHEN** the user resumes interrupted work
- **THEN** only remaining preview members are processed and committed rides are never downsampled twice
- **WHEN** the user stops instead
- **THEN** remaining history stays unchanged and no further restart prompt appears for this operation

#### Scenario: Stale decision

- **WHEN** a decision targets a replaced operation or resume is repeated
- **THEN** it cannot start another job or affect a replacement
