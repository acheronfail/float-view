# Proposal

## Why

The session dropdown is crowded and the marker navigator takes space above the plots even though markers already have interactive chart and map targets.

## What Changes

- Use the Board actions overlay for individual session controls, preserving all actions.
- Remove the standalone navigator. Let riders hide or restore ride markers in the open review and inspect overlapping markers in place.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-telemetry-review` groups review controls in the overlay.
- `session-ride-markers` defines visibility and direct selection.
- `session-location-review` respects hidden markers in the map preview.

## Impact

Shared Svelte header, session review and browser coverage. No changes to recording, persistence, APIs, dependencies, session lists or ride statistics.
