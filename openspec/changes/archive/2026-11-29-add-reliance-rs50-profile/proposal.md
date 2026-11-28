# Proposal

## Why

Riders with custom Reliance RS50 packs need a cell-specific battery percentage estimate.

## What Changes

- Add Reliance RS50 to the Advanced battery cell profile picker.

## Capabilities

### Modified Capabilities

- `battery-state-of-charge` includes the Reliance RS50 profile and its pinned voltage curve.

## Impact

The shared service and development mock publish an updated cell curve catalog. Named pack preset defaults, saved pack settings, and controller behavior are outside the scope.
