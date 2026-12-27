# Proposal

## Why

A quick battery check followed by a long disconnect can leave half the chart empty when recording resumes with an unknown interruption reason. Riders need to see both parts of the session together.

## What Changes

- Collapse recorded breaks longer than 60 seconds, including connection losses, into narrow dashed separators and distinguish disconnects from deliberate pauses.
- Keep the full session selected and preserve original timestamps, disconnected traces and ordinary gaps.

## Capabilities

### Modified Capabilities

- `ride-continuity` changes how session charts represent recording breaks.

## Impact

Replace the shared frontend’s pause-only display rule and update chart tests. No automatic focus, new dependencies, API changes, recording changes, storage upgrades or summary changes.
