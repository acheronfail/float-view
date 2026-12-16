## Why

Riders need to see which Refloat settings changed during a ride, even after editing or deleting a saved Tune. Telemetry alone cannot reconstruct them.

## What Changes

- Capture the first available current Tune and subsequent distinct observations, including verified writes.
- Add timestamped Tune comparisons and timeline positions to session review.
- Exclude restoration, new board polling, retroactive reconstruction and board-specific settings.

## Capabilities

### New Capabilities

- `session-tune-history` — durable Tune observations and ride review.

### Modified Capabilities

- `backend-contract` — bounded authenticated access to recorded Tunes.

## Impact

Shared Rust recording and history, Apple and Android through their existing loopback service, frontend and mock, and conformance. Reuse session events and archive storage. No new dependency, migration or superseded path.
