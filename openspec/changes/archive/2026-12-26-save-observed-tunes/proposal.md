# Proposal

## Why

Save and Overwrite currently load editor configuration and reread values already available to Tune recognition.

## What Changes

Use the active Rust observation for local saves and overwrite comparisons. Keep Apply checks unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- backend-contract adds local observation preview and capture.
- refloat-configuration allows capture from the latest eligible observation.
- live-board-dashboard removes editor admission from capture.

## Impact

Shared Rust service and both hosts through loopback, frontend, mock and conformance. No storage changes.
