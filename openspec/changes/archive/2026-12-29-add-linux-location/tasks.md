# Tasks

## 1. Adapter

- [x] 1.1 Implement desktop availability, permission recovery and composition with Bluetooth facts.
- [x] 1.2 Handle capture, cancellation, provider loss, validated fixes and speed without blocking the OS loop.

## 2. Verification

- [x] 2.1 Cover permission outcomes, malformed or stale fixes, stream replacement and shutdown. Check Linux builds and shared consumers.
- [x] 2.2 Check actual portal operation and teardown without disclosing location. Document setup, test results and remaining parity limits.

## Verification

- Desktop and headless Linux tests passed. The suite covers disabled services, denial, retry, Bluetooth preservation, signal ownership, session replacement, bounded queues, malformed fixes, movement filtering and missing speed uncertainty. Rust formatting and warnings-denied Clippy passed.
- All 221 shared service library tests passed, including capture eligibility, persistence, revocation, stale observations and calibration privacy. The Linux browser restart check and a live disabled-switch API check passed.
- A fresh isolated portal session with the installed GeoClue provider and a temporary authorization agent passed the opt-in Rust test. Permission completed without a recorded point, a real capture delivered a valid fix, and the provider stopped. An authenticated host check confirmed permission survives Bluetooth refresh with recording still disabled.
- The existing desktop portal denied further requests after the temporary agent exited. The desktop location switch was restored to off. No desktop services were restarted. The tests did not verify a moving ride, GPS speed accuracy or additional distributions.
