# Proposal

## Why

Normal and Custom dashboards duplicate action definitions and picker and button behavior. A compact widget can be omitted from one surface.

## What Changes

Share catalog eligibility, compact rendering and searchable grouped choices. Keep normal Live View limited to existing values, actions and controls, including its empty slot. Preserve independent editing gestures.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- live-board-dashboard defines shared compact choices and picker behavior.

## Impact

Rust catalog validation, frontend and tests. Remove duplicate slot metadata, picker logic and control dispatch. No new choices, storage changes, API changes or dependencies.
