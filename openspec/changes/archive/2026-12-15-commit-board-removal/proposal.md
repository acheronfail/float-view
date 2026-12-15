# Proposal

## Why

Forgetting a board can report failure after its removal is durable. Retrying then reports a missing board. Neither response reflects the rider's completed action.

## What Changes

Accept durable removal immediately and make repeats harmless. Retain pending cleanup while readers finish or deletion fails. Reuse the process owner's cleanup and diagnostic paths. Remove the special failure branch for an already removed board.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-contract` defines when board removal succeeds and how retries behave.
- `backend-conformance` verifies immediate unavailability and repeat requests.
- `platform-hosts` refers both hosts to the shared deletion rules.

## Impact

Apple and Android share the Rust service. The mock and shared tests follow the same API. No new dependency, wire field, storage format, standalone session deletion change or host-specific logic is needed.
