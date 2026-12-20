## Why

Float View discovers an ENNOID XLITE-24 V4 running 6.05 on CAN but never requests its readings. Manufacturer firmware provides enough evidence to support a bounded set of XLITE telemetry layouts.

## What Changes

- Admit audited XLITE and Master-XLITE releases for telemetry over CAN and direct connections.
- Decode each release's values ending exactly, preserving the existing route, polling, recovery and collection limits.
- **BREAKING** Allow null IC temperature, pressure and state of health in the live snapshot when those readings are absent. Identify ENNOID sensor layouts explicitly.
- Offer the shared direct configuration editor for audited hardware, release and schema combinations, including current and default reads, write review and readback.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vesc-bms-telemetry` — identity catalog and values layouts
- `vesc-device-connection` — standalone admission
- `native-core-migration` — Rust identity and selection rules
- `backend-contract` — ENNOID selection and absent sensors
- `vesc-bms-configuration` — direct ENNOID configuration admission
- `live-board-dashboard` — sensor labels and unavailable readings

## Impact

Shared Rust protocol, service and live snapshot projection, both hosts' shared loopback contract, Svelte, mock and conformance. No storage changes or new configuration operations.
