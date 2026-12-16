# Proposal

## Why

On long rides, settled zooms can load multiple large offscreen groups before the visible plot. Repeated reads of overlapping windows scan the same samples and the WebView redraws distant plots.

## What Changes

- Prioritize visible charts, fetch nearby groups progressively and remove the special scheduling path for Energy.
- Reduce native scanning and repeat work under a fixed memory budget. Keep existing history semantics and cancellation.
- Avoid unnecessary geometry and map work during navigation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-telemetry-review` prioritizes the visible group on range changes.

## Impact

Svelte chart review and the shared Rust history reader. No contract, dependency, schema, export, recording or host ABI changes. Changing reduction quality or dropping visible traces is out of scope.
