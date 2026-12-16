## Why

An incompatible previously pruned ride can fail a whole batch. The preview reports every reviewed ride as eligible and permits confirmation when nothing would change.

## What Changes

- Skip incompatible or unchanged rides, show eligible and skipped counts with estimated savings, and disable confirmation when none qualify.
- Keep single-ride validation, frozen membership, recovery, cancellation accounting and the selector outside the scope of behavioral changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-contract` defines completed preview counts and shared confirmation behavior.

## Impact

Correct the shared Rust service, TypeScript contract semantics, mock, UI and tests. Reuse existing counts, removing the assumption that all reviewed rides are eligible. No new fields, native bindings, dependencies or persistent schema changes.
