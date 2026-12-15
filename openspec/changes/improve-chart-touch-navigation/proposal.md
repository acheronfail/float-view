# Proposal

## Why

Switching between Info, Zoom and Pan interrupts ride review. A point of interest should stay selected while the rider scrolls through other plots.

## What Changes

- Remove the touch mode control. Combine direct inspection, double-tap zoom and simultaneous pinch and pan.
- Add a shared, one-handed full-ride navigator while zoomed and brief selection feedback for chart annotations on supporting hosts.

## Capabilities

### Modified Capabilities

- `session-telemetry-review` covers navigation and persistent touch inspection.

## Impact

Change shared session UI, browser tests and mobile WebView UI feedback only. Keep mouse and keyboard controls, map filtering, backend APIs, storage and live dashboard charts unchanged. No new dependencies or device permissions.
