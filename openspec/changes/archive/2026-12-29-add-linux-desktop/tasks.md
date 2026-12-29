# Tasks

## 1. Native presentation

- [x] 1.1 Wire the Linux desktop launch, lifecycle and navigation. Test page policy, WebKit startup and recovery.
- [x] 1.2 Integrate native export presentation. Verify save and cancellation lifetimes and shared browser behavior.

## 2. Desktop services

- [x] 2.1 Deliver shared notification effects. Test warning replacement, clearing and unavailable service behavior.
- [x] 2.2 Check the local location stack and document permission, provider and verification limits.

## 3. Integration

- [x] 3.1 Document dependencies and launch commands. Check notices, builds, formatting, affected tests, native startup and headless conformance.

## Evidence

- `just run linux` launched the native host on Wayland. A virtual X11 run rendered the built frontend and exited cleanly on termination. The [desktop tests](../../../../docs/development.md#linux-desktop-checks) passed navigation, forced WebKit recovery, Save, Cancel, independent warning updates, missing service and notification daemon replacement. The notification test used a private service. No real ride alert or location request was sent.
- Both Linux feature configurations passed Rust tests and Clippy with warnings denied. Rust formatting, 16 loopback tests and the Linux browser reload/restart conformance test passed.
- Frontend build, Svelte checks, 40 focused frontend tests, changed frontend file formatting and the locked license notice comparison passed.
