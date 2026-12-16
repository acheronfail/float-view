## Context

Ride commits and catalog progress live in separate SQLite databases. A cancelled checkpoint cannot undo a ride transaction.

## Goals / Non-Goals

Preserve irreversible progress and make deferred file reclamation independent of pruning. Preserve the existing session lease and worker bounds. No new host operations or retry controls.

## Decisions

- Capture the original job size, file lengths and history revision before execution. Reconcile a newer revision before handling cancellation and at startup. Save cursor, measured savings and deferred work atomically in the catalog.
- Key deferred cleanup by recording with cascading deletion. Use the existing worker only when pruning is idle. Limit retries to three with increasing delays. Run checkpoint and incremental compaction only.
- Surface measured changes in owned SQLite file sizes separately from preview estimates. A dismissible summary reports committed, unchanged and pending outcomes. Identify unsuccessful retries without promising ongoing work.
- Log closed failure categories. Only contention and lack of compaction progress are recoverable automatically. Treat storage exhaustion, corruption and uncertain persistence as unsafe.

## Risks / Trade-offs

The catalog upgrade must preserve existing frozen batches. Older jobs without measurements cannot reliably report savings. File lengths describe application storage and may differ from device-wide free space.
