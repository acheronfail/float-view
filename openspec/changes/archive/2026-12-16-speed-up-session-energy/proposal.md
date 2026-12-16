# Proposal

## Why

Every change of the chart range can fetch dozens of exact sample pages and repeat database integrity checks. Most of the resulting readings never reach the screen.

## What Changes

- Reduce session Energy in Rust in one bounded series request and reuse cumulative readings for later windows.
- Reuse successful integrity checks only for unchanged session files. Keep independent read leases, cancellation and snapshot checks.
- Remove the production WebView sample paging and Energy calculation loop.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-contract` gains a session energy mode for series queries.
- `session-telemetry-review` uses the reduced result for ordinary and map views.

## Impact

The shared service, TypeScript client, mock and conformance suite change together. Both native hosts share the loopback implementation. No native ABI, storage, recorded data or export changes. New dependencies and changes to Energy accounting are out of scope.
