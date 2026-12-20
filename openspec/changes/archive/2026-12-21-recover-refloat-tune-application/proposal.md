# Proposal

## Why

A successful refresh can race its state update and silently stop Tune application. A failed confirmation can also leave a stale Active label and falsely report a disconnect.

## What Changes

- Wait briefly for the confirming read to settle and recheck the reviewed target before writing.
- Replace the generic invalidation latch with separate connection and read recovery paths. Restore Active only from trusted values.
- Record closed Tune review events through the existing authenticated diagnostics method.

## Capabilities

### Modified Capabilities

- `refloat-configuration` covers confirmation, read-only recovery and Active status.
- `backend-contract` extends diagnostics.report across the mock and shared host implementation.
- `support-diagnostics` covers retained Tune decisions.

## Impact

The shared UI and Rust service change together. No new dependency, host binding, storage layout, BLE command, automatic retry or relaxed write policy is needed. Diagnosing an individual rider’s transport is outside scope.
