# Proposal

## Why

Four hosted Mac requests per release frequently stall signing and TestFlight delivery. A tagged build should finish without needing another Mac after packages are ready.

## What Changes

- Share one protected Mac for both store builds alongside the existing direct Mac.
- Verify signed packages on macOS and deliver them independently on Linux using Apple's Build Upload API.
- Retain verified binaries, per-platform retry evidence and separate signing and upload environments.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-distribution` specifies a two-Mac release and verified Linux handoff.

## Impact

Changes Build apps, release scripts, tests and operator instructions. Removes duplicated store setup and altool transport. No app, storage, public wire, Android, review, tester or nightly policy changes.
