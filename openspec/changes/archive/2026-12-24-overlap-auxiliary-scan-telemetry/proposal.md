# Proposal

## Why

A post-activation BMS scan can occupy the only request slot for several seconds and interrupt live data even though the controller handles direct reads during the scan.

## What Changes

- Allow one direct Refloat telemetry or lighting observation while awaiting auxiliary CAN discovery. Keep all writes ordered and all other request pairs exclusive.
- Exclude controller identification, forwarded traffic, controls and configuration from overlap. No general pipelining or timeout changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vesc-bms-telemetry` defines the narrow exception.
- `vesc-device-connection` preserves activation and reconnect rules.
- `native-core-migration` updates shared scheduling and attribution.
- `platform-hosts` preserves background polling with the same exception.
- `backend-conformance` covers compact polling during discovery.

## Impact

Replace the sole outstanding request slot in the shared Rust scheduler. No new queue, dependency, host API, public contract or storage change.
