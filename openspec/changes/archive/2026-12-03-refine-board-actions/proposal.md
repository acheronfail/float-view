# Proposal

## Why

The live Board actions overlay is difficult to scan when its grid mixes display choices, ride tools and hardware actions. Riders need direct access to common controls and clear feedback about active board issues.

## What Changes

- Group the live actions into compact cards, with a display selector, direct Refloat controls, board information, maintenance actions and a split connection row.
- Distinguish current fault and location warnings from historical faults. Keep the existing paused-ride finalization path and remove the duplicate live End ride action.
- Use consistent unbacked line icons for menu actions and preserve the existing control readiness and confirmation rules.

## Capabilities

### Modified Capabilities

- `live-board-dashboard` updates the connected-board menu, fault treatments and disconnect entry points.

## Impact

The shared frontend and its focused browser coverage change. The backend contract, native integrations, stored data and controller policy are outside this change.
