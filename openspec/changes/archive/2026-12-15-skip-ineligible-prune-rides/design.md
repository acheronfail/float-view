## Context

The worker reads the retained resolution before selection. The single batch already stores preview membership and counts. Clients receive completed and eligible counts.

## Goals / Non-Goals

Make eligibility predictable across storage, mock and UI. Keep single-ride recovery, the pruning algorithm, native bindings and storage format unchanged.

## Decisions

- Share the resolution predicate with the SQLite pruner. Skip known incompatibilities in batch work only. Mark only rides that would lose samples for confirmation, avoiding redundant work and compaction on skipped rides.
- On completed previews use completedSessions for reviewed rides and eligibleSessions for rides that would change. The difference gives skipped rides without a new counter on the wire.
- Show savings in bytes. Recorded sample counts can include samples removed in earlier jobs, so avoid presenting that difference as this batch's savings.

## Risks / Trade-offs

Errors unrelated to resolution compatibility must still fail. Preserve recovery of committed work from existing jobs. Test mixed histories and zero eligibility through the shared UI.
