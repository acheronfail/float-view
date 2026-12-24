# Tasks

## 1. Native interaction

- [x] 1.1 Project eligible actions and route current taps through existing Rust control dispatch with stale, busy and reconnect coverage.
- [x] 1.2 Connect the shared intent to the running Apple owner and test bounded disable confirmation and invalidation.
- [x] 1.3 Render buttons on eligible summaries, keep other presentations informational and capture simulator screenshots.
- [x] 1.4 Recheck queued package writes at transmission and exercise a riding transition during a read.

## 2. Verification

- [x] 2.1 Run affected Rust, Apple, iOS packaging, formatting and OpenSpec checks.
- [x] 2.2 On an iPhone with a safely disengaged board verify background interaction through the system Lock Screen, cancellation, telemetry confirmation and rejection of outdated actions across reconnect.

## Evidence

- Working tree on `fae13d41`. All 298 tests for the service, connection coordinator and Apple FFI passed, including a queued disable regression reproduced before the fix. Rust formatting and warnings-denied Clippy passed.
- All 57 Apple backend tests passed, including the Live Activity interaction tests. The broader Apple suite also reported an unrelated light-mode artwork tint expectation in `MacThemeTests.loadingArtwork`.
- Frontend build, iOS app and extension builds, local signing, intent metadata in both targets, Swift formatting and strict change validation passed. Captured light and dark simulator previews. Device installation succeeded. The user verified cancellation, disable confirmation and re-enabling on the Lock Screen with a connected board.
- The user confirmed reconnect cleared an outstanding warning without changing balancing and restored fresh controls. The system authentication policy is set on the intent. The device check did not separately observe a passcode or biometric prompt.
- Direct conformance and the focused Refloat 1.3.2 iOS scenario passed. The full simulator suite stopped at a location prompt, then reported `session.export` unavailable with the system share sheet visible after location access was preconfigured. Export behavior is outside this change.
