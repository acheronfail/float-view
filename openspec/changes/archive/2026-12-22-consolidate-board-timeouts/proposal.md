# Proposal

## Why

A board operation can fail while its individual replies are still on time. Tune verification exposed this problem and a slow BMS schema download can also outlast its callers.

## What Changes

- Group board deadlines by purpose and give ordinary operations explicit scheduling time.
- Give verified writes time for all phases and let a bounded schema download finish through both callers.
- Remove scattered client overrides and independent waiter choices. Preserve one-way acceptance and existing confirmation rules.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-rust-backend-service` — align board operation deadlines across the service, loopback and clients.

## Impact

Shared Rust scheduling, dispatch, loopback, frontend and conformance tests. No changes to the wire contract, persistence, native Bluetooth settings, polling, retries or firmware support. Unrelated local work and file transfers are outside scope.
