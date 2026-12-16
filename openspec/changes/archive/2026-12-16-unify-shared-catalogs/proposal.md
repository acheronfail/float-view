## Why

Catalog additions require synchronized edits to hand-copied lists. The development backend already accepts recording settings and dashboard values that the shared service rejects or changes.

## What Changes

Give each shared catalog one owner, derive consumers and replace inventory counts with consistency checks. Match existing service behavior in development. Retain independent examples and negative tests.

## Capabilities

### Modified Capabilities

- `backend-conformance` covers shared definitions, changes to catalogs and cross-target validation parity.
- `battery-state-of-charge` identifies the service-owned curve catalog.

## Impact

Shared Rust service, frontend, mock, simulator and CI checks. No new product choices, protocol families, wire shapes, storage changes, generated API layer or native host behavior.
