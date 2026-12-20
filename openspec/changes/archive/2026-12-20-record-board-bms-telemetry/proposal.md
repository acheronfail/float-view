# Proposal

## Why

Controller charge fields can stay at zero even while an independent BMS measures charging. Riders need the separate readings in saved sessions to investigate charging interruptions and cell balance.

## What Changes

- Extend existing temperature capture with optional numeric readings from the selected, fresh BMS and record observation age.
- Make them available in review, portable sessions and CSV. Replace the former blanket exclusion of BMS data.
- Preserve rides without a BMS, existing controller fields and standalone live-only operation. No new polls, device support, settings, control writes or schema migration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-contract` — specify bounded optional BMS session fields and availability.
- `backend-conformance` — verify historical BMS evidence and continued isolation.
- `session-telemetry-review` — identify independent readings in chart groups.

## Impact

Shared Rust runtime and session extension capacity, frontend field metadata and mock, and canonical conformance. Both hosts use the existing session reader, archive and transport without new bindings or dependencies.
