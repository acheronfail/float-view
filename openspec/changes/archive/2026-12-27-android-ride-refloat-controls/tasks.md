## 1. Android notification

- [x] 1.1 Decode the shared offer and submit matching taps on the serialized OS bridge.
- [x] 1.2 Bind actions to the active service and current step, expire confirmations, require unlock and revoke stale taps.
- [x] 1.3 Render native actions, warning and Disconnect while preserving telemetry and promotion.

## 2. Verification

- [x] 2.1 Run focused Android interaction and notification tests and validate the spec and diff.
- [x] 2.2 Exercise the background notification with the software board on Android, including cancellation, confirmation, enablement, expiry, reconnect and riding. Capture screenshots.
- [x] 2.3 Verify authenticated background actions and reconnect on a physical Android phone with a stationary, disengaged board and restore the original state.

## Evidence

- Android Debug and Conformance builds passed. All 62 debug unit tests and 6 ride notification instrumentation tests passed.
- Android 16 emulator with a software board, ordinary ongoing notification. Cancel, ten-second expiry, reconnect while confirming, Disable with confirmation, Enable, riding telemetry and Disconnect passed. A locked device required a PIN for writes. Unlocking after the deadline left balancing unchanged. All warning buttons fit at 130% text size.
- The tester confirmed the physical Android check in 2.3 passed with the local debug APK built from the notification implementation in `fae17968`. The emulator did not promote the notification to a Live Update.
