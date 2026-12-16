# Proposal

## Why

A board restart can reset watt-hour counters during a ride. Today one decrease hides subsequent Energy readings even when hours of valid data remain.

## What Changes

- Replace permanent invalidation with independent running totals of observed counter increases.
- Break the affected traces at resets, indicate resets on the chart and explain what totals include.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-telemetry-review` will retain accumulated energy across counter decreases.

## Impact

Shared frontend and tests only. Existing recordings use the same sample pages. No changes to storage, protocol, dependencies or native hosts. Estimating missing energy or integrating power is out of scope.
