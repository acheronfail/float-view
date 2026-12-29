# Tasks

## 1. Build foundations

- [x] 1.1 Port free space, durable replacement and owned path checks with Unix regression coverage.
- [x] 1.2 Add the Windows host and browser launch path, including lifecycle, timers, isolated user data and explicit unavailable integrations.

## 2. Bluetooth

- [x] 2.1 Implement Windows radio observations, bounded BLE discovery, UART profile discovery, subscriptions, ordered writes and teardown.
- [x] 2.2 Cover identity, discovery, capabilities, cancellation, overflow, stale callbacks and write progress with software tests.

## 3. Verification

- [x] 3.1 Cross-build Windows x64, check affected Rust consumers, regenerate notices and document local commands.
- [x] 3.2 Verify on Windows with MSVC, browser reload, storage restart, radio states and ESP32 discovery, ride, export and reconnect. Record reset and restoration.

## Evidence

- The Linux x64 build linked the Windows GNU release and test binaries. The release imports Windows system DLLs and contains the complete production frontend. Both Windows and Linux Clippy checks passed.
- All eight portable Windows adapter tests passed on Linux. The affected storage, backend, loopback, native binding and Linux host suites passed, including isolated desktop close and reopen, browser reload and settings persistence. TypeScript, endpoint and fixture checks, the ownership audit and locked notices check passed.
- The browser ride scenario now disconnects the frontend, observes continued telemetry and checks that the same recording gained samples on reconnection. A Linux ESP32 reference run passed identity, ride including CSV download, and unexpected disconnect. The fixture returned to READY and the radio was restored.
- Windows x64 GNU release and native MSVC debug builds passed the [Windows checks](../../../../conformance/README.md#windows-checks), including Edge render and reload, settings restart, credential rotation and junction rejection. The affected native Rust suites passed after correcting the traversal test to preserve literal parent components on Windows. Seven scale benchmarks remained ignored.
- Both builds passed all 20 desktop ESP32 scenarios across runs. MSVC passed the six focused scenarios together and 19 consecutive scenarios in the full suite. The last reconnect scenario passed again separately. Both included same-session recording through client closure, CSV download and reconnect. The VM required retries for slow BLE setup, a fixture notification error and a cadence outlier. No timing thresholds were changed.
- Windows reported the missing adapter, powered on, powered off and recovered without restarting during the power cycle. After recovery the production runner passed identity again. Both USB devices returned to Linux, the ESP32 acknowledged RESET with READY, and Bluetooth was off without discovery or connections.
