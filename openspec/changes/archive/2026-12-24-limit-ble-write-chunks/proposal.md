# Proposal

## Why

A board disconnected after submission of the first large BLE chunk of a Tune write. The next chunk never started. After reconnecting the rider saw a disabled Check board action. Use conservative outbound segmentation for all boards and keep recovery read-only.

## What Changes

- Bound every outgoing BLE chunk by the smaller of 20 bytes and the selected platform capacity.
- Preserve negotiation, inbound capacity, write mode, pacing, deadlines and mutation checks. Never replay a failed write.
- Remove the obsolete outgoing ceiling, retain write mode and completion in diagnostics, and give an interrupted Tune review an actionable recovery path.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-ble-transport-policy` — limit outgoing segments independently of negotiated receive capacity.

## Impact

Shared Rust transport, native adapter checks and diagnostics, Tune UI and software conformance. The existing Tune recovery and diagnostic requirements still apply. No public API, new dependency, storage migration or firmware change.
