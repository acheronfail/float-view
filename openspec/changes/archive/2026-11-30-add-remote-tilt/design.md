# Design

## Control surface

Live opens one full-screen control from the Refloat group across board views. The vertical rail captures a primary pointer and takes its displacement from the press position. The center position is neutral. The adjacent angle is the board's reported remote setpoint. Release and cancellation reset the rail immediately. A revoked gesture requires a fresh press. The control is never restored through the UI checkpoint.

Upward travel defaults to nose down. Positive UART input and positive reported setpoint mean nose down on the tested boards. The in-panel switch swaps the labels and command sign at the input boundary. The displayed angle uses nose-up-positive convention. The shared settings store persists the choice across boards and launches. Reversing direction first ends any held input and waits for the revision-checked save to confirm the new direction.

## Authority and transport

Use the fixed VESC joystick packet. It feeds the same Nunchuk state as Float Control's LispBM call and needs no REPL or firmware extension. On exact audited Refloat releases and VESC 6.02, 6.05, 6.06 or 7.00, require decoded current UART configuration, a positive tilt limit below 30°, and a zero Refloat move limit. Refloat 1.0 through 1.2 uses Throttle Current Maximum. Refloat 1.3 uses Maximum Move Speed. Once current Refloat settings qualify, read App Cfg on the selected route and require the firmware-matched layout and disabled VESC Nunchuk motor output. Offer in-app Refloat setup through the existing editor when package settings need changes. Prepare the draft for review and use the editor’s ordinary write confirmation. Read VESC App Cfg only. Refloat command 15 is excluded because it also moves the wheel.

The firmware handles receiver input and expiry with its existing shared UART state. The last delivered UART update can override an earlier one, including at center. Float View has no receiver ownership signal and gives no takeover guarantee.

The shared service binds the gesture to the foreground client and connection generation. Held input refreshes every 50 ms. Skip ticks when the transport is busy and retain no pending non-neutral frame. On release or cancellation, send one bounded best-effort neutral as soon as the existing BLE writer can accept it. Keep due telemetry and partial frames intact. A failed release falls back to firmware expiry. No host write-mode or storage changes are planned.

If a normal balancing observation becomes stale, pause non-neutral writes. Keep an already held gesture during a gap of at most 500 ms since the last observation. A confirmed disengagement, unavailable IMU authority, or a longer gap ends the gesture. Resumption requires a fresh update from the same held gesture and fresh balancing evidence.

## Verification

Verify admission and the exact direct and CAN-forwarded payload in software. Compare neutral, link loss, receiver interaction and ride telemetry on physical boards using the supported Apple and Android paths before archiving.
