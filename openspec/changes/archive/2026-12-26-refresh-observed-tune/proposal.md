## Why

Refresh currently opens the editor configuration even though the startup decoder can read current settings directly.

## What Changes

Refresh and its retry will request current settings only, then repeat the local Tune lookup. Keep full admission for explicit review and capture.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- backend-contract defines the read-only refresh.
- live-board-dashboard separates Refresh from editor admission.

## Impact

Shared Rust configuration, coordinator and service, loopback dispatch used by both hosts, contract, mock, Tunes and conformance. No storage changes.
