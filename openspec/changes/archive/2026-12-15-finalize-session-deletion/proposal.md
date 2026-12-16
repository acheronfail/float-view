## Why

Deletion already requires confirmation, but the contract offers cancellation that the app never exposes. An open reader can leave hidden files behind until another deletion or restart.

## What Changes

- **BREAKING** Remove `session.delete.cancel` and the delete operation kind. Keep the existing `session.delete` acknowledgement.
- Hide confirmed deletions immediately, including in board statistics and visible storage totals.
- Let existing readers and exports finish. Automatically remove their source files after the last reader closes and recover interrupted cleanup at startup.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-contract` defines final deletion and visible state.
- `shared-rust-backend-service` owns deferred removal.
- `platform-hosts` protects readers through removal.
- `backend-conformance` verifies immediate visibility and delayed cleanup.

## Impact

Update the frontend contract, mock, Rust service, loopback dispatch, store and tests. Both hosts use the existing process owner. No schema, archive format or binding changes.
