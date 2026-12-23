## 1. Changes

- [x] 1.1 Withdraw expired queued Refloat writes and test dispatch, lease cleanup and in-flight verification.
- [x] 1.2 Reconcile out-of-order Tune failures and test automatic recovery, competing work and bounded fallback.

## 2. Verification

- [x] 2.1 Run focused Rust, conformance, frontend, browser and spec checks.
- [x] 2.2 Repeat delayed discovery and lost acknowledgement on the physical ESP32 bridge. Record order, write counts, recovery and restoration.

## Verification evidence

- Coordinator tests covered cancellation, lease cleanup, stale expiry and verification after dispatch. Direct conformance held a CAN scan beyond the service budget, then verified zero writes and unchanged settings.
- Chromium and WebKit exercised pending write settlement, timeout, competing work and reconnect. All eight Tune browser tests and 23 Tune-related unit tests passed.
- All 341 affected Rust tests and 14 direct method tests passed. Direct conformance, warnings-denied Clippy, formatting, frontend build, Svelte, ESLint and TypeScript checks passed.
- On fae19ca2 with this change, both expired Tune trials on the ESP32 bridge sent zero write chunks. All three lost-acknowledgement trials recovered with one automatic read and no repeated write, including a failure delivered 200 ms before settlement. Fresh reads verified restoration. Linux BlueZ exercised physical BLE with a simulated controller. Native Apple and Android behavior remains unverified.
