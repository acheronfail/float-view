# Proposal

## Why

Brief crossings of the configured full voltage while charging can leave a striped warning on screen even after the pack falls below full. The current display also hides whether the BMS is balancing cells.

## What Changes

- Confirm small above-full excursions during charging and balancing, retaining immediate warnings outside that narrow case.
- Replace the binary charging label with a stable indication of charging or cell balancing and identify average cell voltage.
- Leave charge estimation, speech, device protection, wire formats and storage unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `live-board-dashboard` gains charging-aware voltage qualification and cell balancing presentation.

## Impact

Shared Rust visual warning policy, Svelte live views, service and browser tests. No new dependencies, host code or public fields.
