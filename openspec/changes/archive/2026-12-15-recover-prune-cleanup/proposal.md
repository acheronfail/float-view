## Why

Cancelling cleanup after a ride commits hides an irreversible change. A temporary compaction problem also stops unrelated rides and leaves no automatic way to recover the space.

## What Changes

- Count committed rides exactly once and show a dismissible outcome with measured storage savings and unchanged counts.
- Persist deferred cleanup, retry it automatically with a cap and record failures in local diagnostics. Continue after cleanup contention or lack of progress. Stop on unsafe storage failures.
- Leave selection, preview eligibility and the explicit restart decision for remaining pruning unchanged. Add no manual repair controls.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-contract` defines outcomes, cancellation and automatic cleanup.
- `public-data-compatibility` covers the new catalog marker.

## Impact

Replace the shared worker's combined success test with separate commit and cleanup outcomes. Extend shared state, mock and UI through existing host bindings. Upgrade catalog storage to 104 without changing ride files or archive formats. No new dependencies.
