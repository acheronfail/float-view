# Proposal

## Why

A controller reading above full currently looks like an overcharged battery even when the BMS reports lower cell voltages. A zero input current and a misleading charge target compound that ambiguity.

## What Changes

- Prefer fresh coherent BMS pack and cell readings automatically and identify controller and cell warnings independently.
- Show measured charging current, balancing and recurring charge interruptions. Replace the target label with a measurement label.
- Preserve fault priority, controller protection and the existing battery percentage. No new controls, writes, estimation changes or logging changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `live-board-dashboard` — present sourced readings and independent alerts across live views.
- `backend-contract` — publish the highest above-profile cell independently of controller warnings.

## Impact

Shared Rust projection, the shared WebView contract, mock, UI and conformance. Both hosts transport the same snapshot unchanged. No native binding, persistence, dependency or protocol change.
