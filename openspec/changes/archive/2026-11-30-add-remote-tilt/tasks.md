# Tasks

## 1. UX and review

- [x] 1.1 Implement the accessible Live menu and momentary slider with cancellation, board angle and board availability.
- [x] 1.2 Verify the UX with the explicit mock capability in Chromium and WebKit. Capture the menu, slider states and complete in-app setup flow.
- [x] 1.3 Persist slider direction with a default for existing settings. Verify the settings contract, reopening stored settings and restoring the panel after a frontend reload.

## 2. Firmware and live transport

- [x] 2.1 Audit the stock joystick packet and require current VESC and Refloat configuration checks before enabling it.
- [x] 2.2 Wire authenticated gesture ownership, 50 ms held refresh, neutral priority and BLE backpressure.
- [x] 2.3 Audit and verify expanded VESC and Refloat compatibility, including older Refloat move-current and IMU alert behavior.
- [x] 2.4 Prepare required package settings through the existing in-app Refloat editor and verify the review flow.
- [x] 2.5 Run direct/CAN contract conformance, affected host-boundary checks and Apple/Android physical release and telemetry checks. Sync and archive after these checks pass.
- [x] 2.6 Correct the physical direction mapping, overlay setup on the disabled rail, and verify bounded hold behavior during stale balancing telemetry.

## Software verification

The capability-enabled mock passed browser coverage in Chromium and WebKit for the new control and existing Live menu. Both engines also passed the direction update, including the nose-down default, reversal, and reopening the panel. The focused frontend suite passed 98 tests. Frontend checks, the bundle build, and conformance TypeScript checks passed.

Persistence passed Chromium and WebKit reload coverage, mock and direct conformance, and native tests for reopening baseline settings and restoring an app backup. The Apple FFI and Android JNI crates type-checked against the shared settings projection.

The shared native API validates the gesture and returns `invalid_state` when the setup has not passed admission. Mock, direct and direct Refloat 1.3.1 conformance passed the rejection and malformed-input checks. The enabled direct fixture observed the exact joystick and neutral packets on release and client loss, and checked board-reported angle feedback. The packet tests cover direct and CAN forwarding. Run the enabled case from `conformance` with `node --strip-types --test test/remote-tilt.direct.ts`.

The browser cases passed in Chromium and WebKit, including the staged configuration, write confirmation, verified values, and return to the slider. A real Chromium touch drag from each rail edge changed tilt without moving the scrollable panel. The mobile screenshots in `conformance/generated/remote-tilt-review/` cover the pitched-board icon, status above the slider, enabled and locked controls, and setup and recovery states. Editor tests verified both move-limit fields, existing-draft preservation and the revision-checked write after review.

The expanded native fixture matrix passed for all 13 audited Refloat releases across the four supported VESC versions. Board feedback identified the inverted direction and intermittent interruptions. Both browser engines passed the corrected direction mapping, setup overlay and hold through a simulated telemetry gap. Rust boundary tests verified the pause and expiry thresholds. Follow-up board feedback reported that the intermittent interruption no longer seemed to occur. The original interruption had no matching telemetry trace.

All 13 direct conformance cases passed on a rerun after a service startup timeout during concurrent builds. Four focused Rust tests passed for eligibility, stale telemetry and exact direct and CAN packet encoding. A simulated CAN-forwarded controller running VESC 6.06 and Refloat 1.3.1 passed the authenticated hold, release and client disconnect checks, including the forwarded neutral packet and board-reported setpoint. The Apple FFI and Android JNI crates passed `cargo check`.

Refloat 1.3.1 command 15 can drive the wheel after disengagement even when the configured move speed is zero. Float Control for Android 3.6.8 and Refloat 1.2.3 instead use VESC LispBM `set-remote-state`. On VESC 6.06 and 7.00 it writes the same Nunchuk state that a UART receiver uses and can start VESC's Nunchuk motor-output thread. The thread skips output when its control type is None. Refloat 1.3.1 also consumes the UART state through its physical-input path, where Refloat remote move has a separate configuration guard. See [Refloat's stock command](../../../../vendor/refloat/doc/commands/REMOTE.md), [Refloat input and move handling](../../../../vendor/refloat/src/remote.c), and [VESC Nunchuk output](../../../../vendor/bldc/applications/app_nunchuk.c).

## Board checkpoint

Open Remote Tilt and choose **Set up Remote Tilt** if prompted. Review and write the draft while the board is idle. The draft sets UART remote type, a positive tilt limit below 30°, and a zero Refloat move limit. Float View checks that VESC Remote Control Type is Off before it enables tilt.

The maintainer verified on iOS that the board returned to neutral on release and ride telemetry continued. The report did not identify the controller route or firmware.

The maintainer subsequently confirmed that the remaining physical checks passed, including Android BLE, link loss, disengagement, and UART receiver interaction. The follow-up did not specify firmware versions or which controller routes were used.
