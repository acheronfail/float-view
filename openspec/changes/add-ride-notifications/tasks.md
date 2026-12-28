## 1. Ride notifications

- [x] 1.1 Add persisted setting, mock, UI and contract coverage.
- [x] 1.2 Implement shared event and warning effects with policy tests.
- [x] 1.3 Implement Apple and Android delivery and permission handling.

## 2. Verification

- [x] 2.1 Run store, policy, frontend, browser and direct conformance checks.
- [ ] 2.2 Verify native builds and conformance and check grant, denial, foreground and background delivery, replacement and cleanup on devices.

## 3. Announcement history

- [x] 3.1 Record bounded ride-scoped automatic attempts and expose them on demand through the shared contract and mock.
- [x] 3.2 Add the restorable Live menu overlay with empty and populated states.
- [x] 3.3 Verify policy, lifecycle, contract, build and browser interactions.

## 4. Delivery and grouped alerts

- [x] 4.1 Persist independent delivery controls, respect speech opt-out and share notification permission recovery across hosts.
- [x] 4.2 Render conditional settings and expandable grouped alerts with typed readings.
- [x] 4.3 Check the contract, delivery modes, permission actions, grouping and accessibility, then capture sample screens.

## 5. Independent warning notifications

- [x] 5.1 Separate battery voltage and temperature updates and dismissal in Rust, Apple and Android.
- [x] 5.2 Revise the notification description and verify independent updates, recovery and cleanup.

## 6. Live menu preview

- [x] 6.1 Place Alert log on its own row and share on-demand history with the log.
- [x] 6.2 Verify empty and populated previews, updates, saved and guest layouts and capture representative screenshots.

## Evidence

- Live menu preview passed frontend checks, build, 68 focused unit tests and eight Chromium and WebKit cases. The full-width row spans the shortcuts at 320, 390 and 768 pixels. Guest coverage verified empty and new alerts, retained counts, focus and a shared read across menu and log. Captured light and dark examples including the narrow layout.

- Independent notifications passed backend tests for simultaneous warnings, temperature replacement, recovery in either order, stale data, opt-out and disconnect. All four direct telemetry scenarios passed with separate voltage and temperature effects. Android unit tests and Kotlin compilation, frontend checks and build, Chromium settings and alert log tests, TypeScript and Clippy passed. Updated the settings screenshots with sound-neutral copy.

- Verified all four speech and notification combinations against one automatic speed alert in Rust. Store tests cover missing flags in supported settings. Direct and mock conformance exercise full writes, opt-out and speech previews.
- The frontend build and checks passed, including 321 focused tests. Chromium and WebKit covered notification recovery, speech controls and saved volume, log-only feedback, keyboard and touch expansion and an incoming repeat during inspection. Captured 22 light and dark screenshots from the built app with representative data.

- History checks passed for the 100-entry limit, combined messages, muted and unavailable speech, guest reconnect, saved ride resume and new ride isolation. Direct and mock conformance, Android JVM tests, Chromium and WebKit covered the contract and Live menu, including reload and live updates.

- Frontend checks, build, mock tests and Chromium and WebKit announcement interactions passed.
- Product store, backend service, loopback tests, formatting and Clippy passed. Direct conformance and TypeScript checks passed. Simulated telemetry verified combined ride events, temperature eligibility, units and clearing.
- Android debug unit tests and conformance Kotlin compilation passed. No Android target was attached. This Linux host lacks the Apple SDK and Swift toolchain.
- Keep 2.2 open for Apple builds and tests, native conformance and device checks on iOS, macOS and Android. Check opt-in and denial, foreground and background delivery, independent replacement and recovery of both warnings, disconnect and opt-out cleanup alongside live ride controls.
