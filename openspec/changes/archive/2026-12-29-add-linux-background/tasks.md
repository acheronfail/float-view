# Tasks

## 1. Linux desktop

- [x] 1.1 Replace window-owned shutdown with single-instance activation, disposable windows and explicit Quit.
- [x] 1.2 Provide optional tray status, Open and Quit, including tray service recovery.
- [x] 1.3 Scope optional suspend inhibition to active recordings and release on shutdown.

## 2. Verification

- [x] 2.1 Exercise desktop lifecycle, tray behavior and power management, check Linux build modes and update instructions.
- [x] 2.2 Verify closed-window recording and same-session recovery with the ESP32 fixture, including cleanup.

## Verification

- Linux browser and desktop tests passed, including the two isolated WebKit and notification checks. Rust formatting and Clippy, TypeScript checks, fixture matrix and native launch tests passed.
- The [Linux desktop checks](../../../../docs/development.md#linux-desktop-checks) passed repeated tray-free activation, listener replacement and storage release. KDE registered the tray. A private watcher test verified late registration, restart and Quit.
- The [native background scenario](../../../../conformance/README.md#commands-and-ownership) passed twice. The fixture kept receiving requests with the listener closed and the same active session gained committed samples. The fixture reset and adapter power was restored. KDE reported an active suspend inhibitor and released it after the ride.
- Recording tests left location off. The logind fallback, actual system suspend and other desktop environments were not tested live.
