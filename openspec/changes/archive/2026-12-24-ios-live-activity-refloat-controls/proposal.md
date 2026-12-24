# Proposal

## Why

A rider must currently open Float View to change Refloat balancing while stopped. The iOS Live Activity already shows the relevant board state.

## What Changes

- Replace eligible stopped and disabled labels with Disable and Enable on the Lock Screen and expanded Dynamic Island.
- Warn and confirm before disabling. Recheck each request against the connected board and retain telemetry confirmation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-hosts` adds interactive iOS ride presentation under existing Refloat safety policy.

## Impact

The Apple host, widget and shared Rust service exchange a bounded action through the native bridge. Keep the existing labels for unavailable actions. No new dependency, parallel write path, public API, storage change, other platform UI or compact Island interaction.
