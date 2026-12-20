# Proposal

## Why

Temperatures usually change very little between five-second ride updates. Repeating them that often makes it harder to hear changes in speed and load.

## What Changes

- Space temperature announcements across all sources by the longer of 60 seconds and the configured interval and explain the limit in Settings.
- Require active riding for temperature speech, including when combined with other alerts.
- Keep the first eligible warning and the existing cadence for other alerts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ride-announcements` requires active riding and a minimum gap between temperature phrases.

## Impact

The shared Rust service owns timing on every host. Only the Settings description changes in the frontend. No new control, API, storage change, dependency or compatibility cleanup is needed.
