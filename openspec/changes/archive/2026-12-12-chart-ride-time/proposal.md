# Chart ride time

## Why

Session chart inspection shows how long the session has been open. Riders also need to compare points against the accumulated riding time on their widgets.

## What changes

- Add a **Show ride time** toggle to Chart display in the session menu. Session time is the default for each review.
- Use observed riding intervals to show ride time in chart tooltips, including elevation. Keep chart positions, map synchronization and recording-break annotations tied to the session timeline.

## Modified capabilities

- `live-board-dashboard` gains the chart inspection option.
- `backend-contract` gains a bounded, read-only historical query.

## Impact

The shared frontend, mock and loopback reader change. Storage, archives, live counters and native host bindings keep their existing formats and behavior. The change adds no dependencies.
