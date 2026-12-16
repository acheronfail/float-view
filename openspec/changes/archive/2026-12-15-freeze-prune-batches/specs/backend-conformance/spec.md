## MODIFIED Requirements

### Requirement: Canonical pruning conformance

The mock, shared Rust pruner and canonical black-box targets SHALL consume immutable pruning vectors covering exact retained sequences, protected evidence, counts, revisions, cancellation and recovery.

#### Scenario: Apply immutable pruning vectors

- **WHEN** canonical prune vectors run
- **THEN** conformance SHALL apply immutable pruning vectors to the mock, shared Rust and decoded black-box targets. Vectors SHALL define elapsed-zero bucket alignment, first/last rows, first non-null field sources, per-field minimum/maximum roles, greedy maximum-coverage selection, stable field and extension ordering, nulls, multi-role rows, phase-boundary pairs, event sources, earliest-tied summary sources, the eight ordinary-row cap, aligned coarser re-pruning, recorded/stored counts, and expected history revisions. Canonical scenarios SHALL cover preview, one ride, preview-bound batches, rejected stale confirmations, active or paused rides, rides completed or imported after preview, deleted members, restart with explicit resume or stop, ineligible skips, cancellation before commit, cancellation between rides, crash recovery, stale snapshots/cursors, exports, bounded selector/temp-file resources, WAL checkpoint, and interrupted incremental compaction.

#### Scenario: Deterministic capped selection

- **WHEN** a bucket offers more than eight ordinary source candidates across many numeric fields
- **THEN** every implementation retains the same at-most-eight rows after protected evidence and reports the same uncovered roles

#### Scenario: Atomic cancellation and batch progress

- **WHEN** cancellation or process interruption occurs at each transaction and between-ride seam
- **THEN** every ride is either wholly old or wholly revised, completed batch work is not repeated, and bounded progress reaches the same recoverable state

#### Scenario: Logical prune before compaction

- **WHEN** pruning commits and incremental vacuum is interrupted
- **THEN** exact retained history, revision, events, summaries, and export disclosure remain correct while reclaimable pages stay resumable

#### Scenario: Bounded pruning resources

- **WHEN** preview and pruning process a pathological raw ride and are cancelled at selection, checkpoint, and vacuum seams
- **THEN** measured native memory remains independent of raw sequence count, temporary keep storage is removed, and actual file reclamation remains distinguishable from its preview estimate

#### Scenario: Stale consumer after prune

- **WHEN** a frontend uses a pre-prune snapshot, cursor, cache response, or export read after the history revision advances
- **THEN** every target rejects or discards it and requires refreshed metadata without mixing removed and retained rows
