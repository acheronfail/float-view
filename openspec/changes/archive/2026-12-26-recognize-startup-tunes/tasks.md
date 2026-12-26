# Tasks

## 1. Read-only recognition

- [x] 1.1 Compare current portable settings in Rust with a bounded observed list filter and matching mock.
- [x] 1.2 Use observation results in Live and Tunes, deferring full configuration until explicit action.

## 2. Verification

- [x] 2.1 Verify command counts, compatibility, invalidation and review through affected Rust, UI and shared service checks.
- [x] 2.2 Capture dashboard, action and library screenshots.

## Verification evidence

- Direct simulated guest reconnect matched a saved Tune across two pages with one normal startup current request and zero additional configuration commands. The deferred CAN discovery case kept its command count and read-only state.
- Mock and direct conformance passed. Rust service, configuration, loopback, shared host, Apple FFI and Android JNI tests passed on Linux. Rust format and affected service Clippy checks passed.
- Frontend check, build, 123 focused tests, lint, formatting and conformance TypeScript passed.
- Chromium and WebKit passed 18 scenarios covering Tune browsing, recovery, explicit download progress, menus and overlays. The mock recorded no configuration requests or individual Tune reads during recognition. Screenshots are generated under conformance/generated/tune-library/.
