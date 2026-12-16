# Proposal

## Why

A rider searching for a spike can drag past all loaded detail and see an empty plot until release. Charts first opened while zoomed may have no overview to fill the gap.

## What Changes

- Refresh visible plots during sustained pans while keeping movement responsive.
- Reuse loaded data and limit speculative reads. Keep the final range and cancellation behavior intact.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-telemetry-review` gains mid-gesture chart updates.

## Impact

Shared session charts and frontend tests only. Reuse the existing reduced series and energy queries. No native, API, persistence, map navigation or dependency changes.
