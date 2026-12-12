## Context

The widget advances its ride timer between consecutive riding observations on the same connection. History retains ride state per sample and records explicit reconnect boundaries. Pruning can remove observations needed to reconstruct the timer exactly.

## Decisions

- Add a snapshot-scoped `rideTime` read to the existing authenticated session-data endpoint. Stream the retained sample prefix and merge adjacent accepted time into intervals. Bound the scan and response, and use the existing cancellable read lease.
- Load the intervals only when **Show ride time** is enabled. Index cumulative duration once for synchronous tooltip lookup, using the existing inspection timestamp for both telemetry and elevation. Mark pruned readings as estimates. Keep the plot scale and all navigation on the session timeline.
- The toggle stays local to the review, like Smooth charts. Switch labels without reloading chart series. Loading and failure appear in the tooltip and the user can switch back to Session time.

## Scope

The existing Rust reader serves both native hosts through the current bindings. Storage, archives and live counters require no changes.
