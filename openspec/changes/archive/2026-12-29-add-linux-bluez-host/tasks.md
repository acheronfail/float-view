# Tasks

## 1. Host

- [x] 1.1 Compose one Linux service, timers, storage and browser endpoint. Document and smoke test launch, reload, restart and the Linux development proxy.
- [x] 1.2 Implement BlueZ discovery, capability reporting, notification and write handling. Test profile variants and stale or failed events.

## 2. Integration

- [x] 2.1 Add an isolated Linux physical target and document its command. Run TypeScript checks and affected runner tests.
- [x] 2.2 Check affected Rust crates, formatting, Clippy and shared conformance.
- [x] 2.3 Run the ESP32 guest, saved, telemetry, control and reconnect checks, verify restoration and record limits.

## Verification

- Linux host, shared service and loopback Rust tests passed, including stale operations and both write modes. Formatting, warnings-denied Clippy, ownership audit and direct conformance passed.
- TypeScript and fixture checks, focused runner and host tests, notice regeneration check, licence test and frontend build passed. Chromium loaded and reloaded both Linux launch commands. The development proxy observed live radio power changes and the isolated restart test retained settings with a fresh token.
- Linux debug build 54ba1ac886dc on the working tree based on fae18cdd passed nine ESP32 scenarios covering saved and guest discovery, direct and legacy telemetry, forced reconnect, control and configuration restoration, ride review and download, explicit CAN routing and standalone BMS. Maximum write was 20 bytes. Each final reset returned READY and radio power was restored.
- Earlier runs exposed a paused ride crossing into guest checks and a late unsubscribe error. The runner now finalizes its saved ride and rejects late errors. The host leaves notifications active until owned links close.
- Physical evidence covers one Linux system and the dual-mode bridge. Command-only peripherals, other distributions and real boards remain unverified.
