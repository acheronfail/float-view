## Why

Showing the current Tune should reuse the settings already decoded at startup. Fetching a schema and individual presets delays the dashboard.

## What Changes

Move read-only matching to the shared service. Defer configuration admission to explicit review, capture or refresh.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- backend-contract adds an observation filter to Tune listing.
- live-board-dashboard and custom-board-dashboard use it without board requests.

## Impact

Rust dispatch, loopback projection shared by both hosts, TypeScript contract, mock, Live UI and conformance. Storage and firmware are unchanged.
