# Proposal

## Why

Riders currently scroll through many plots to piece together a ride. Put whole-session numbers and shortcuts above the map while keeping detailed inspection intact.

## What Changes

- Replace the two footer tiles with a collapsible ride summary and chart links. Clarify End ride with a stop symbol.
- Load extended values from retained observations without moving raw history into the WebView.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-telemetry-review` adds the ride summary and shortcuts.
- `backend-contract` adds a bounded whole-ride statistics read.

## Impact

The shared Rust loopback service, frontend, mock and conformance suite change together. Both hosts use the same endpoint. No host binding, persistence, export, capture or GPS speed changes.
