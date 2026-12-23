## Why

A Tune queued behind CAN discovery reached the board after the service reported failure. When an acknowledgement was lost, the UI could miss automatic recovery because the write status cleared just after the failure reply.

## What Changes

- Prevent expired Refloat configuration writes, including Tune applications, from starting transmission.
- Allow a bounded wait for the failed Tune's own write status before one read-only check.
- Cover both races with regressions and repeat the ESP32 checks. Leave schema download policy unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `refloat-configuration` — enforce write deadlines and tolerate either ordering of failure and state updates.

## Impact

Shared Rust operation handling, Tune review and conformance tests. No wire, storage, firmware or host API changes.
