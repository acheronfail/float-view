## Why

Energy charts can bridge gaps that ordinary series break because exact samples lack the recorded timing context. The mock also ignores the ride phase and retained resolution.

## What Changes

- Return automatic gap flags with exact sample pages on all platforms and use them in energy charts.
- Remove the frontend's fixed automatic threshold and align mock series and pages with recorded cadence.
- Preserve explicit thresholds, energy counter handling and map filtering. No changes to recording, storage, archives or native host bindings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-contract` — Describe automatic continuity on exact sample pages.
- `session-telemetry-review` — Apply the existing chart gap policy to energy across pages.

## Impact

The shared Rust reader and HTTP projection, TypeScript contract, mock, energy consumer and conformance checks change together. Apple and Android share this endpoint. No new dependencies.
