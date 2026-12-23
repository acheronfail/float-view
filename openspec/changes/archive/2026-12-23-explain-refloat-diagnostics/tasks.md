## 1. Evidence

- [x] 1.1 Verify INFO layout, retain schema evidence and compare custom structures.
- [x] 1.2 Explain saved Tune matches and unavailable selections across shared dispatch and UI.
- [x] 1.3 Separate immutable report windows, preserve riding and historical data, update disclosures.

## 2. Verification

- [x] 2.1 Inspect synthetic ZIPs for clipping, privacy, attribution, compatibility and bounds.
- [x] 2.2 Run affected Rust, frontend, browser, integration, conformance and spec checks.

## Evidence

- Vendored Refloat `src/main.c` appends the big-endian Git hash after the 20-byte suffix. Rust tests cover short and legacy packets and a leading zero.
- The synthetic 509 ms gap fills the incident to 768 records. ZIP checks cover both riding flags, frozen named Tune metadata, alias and mismatch reasons, coalesced selections, omitted descriptions and session-independent values. A reopened incident retains its own run, generations and schema.
- Frontend build, type checks, ESLint, 841 Vitest cases and 10 Chromium/WebKit cases passed. The browser tests observe blocked selection by touch and keyboard without an apply request.
- Direct and Express synthetic 1.3.2 exports passed ZIP integrity and entry checks with the normal harness deadlines. Both report signature 1515515682 against reference 421162011, the added startup_delay_switch_half field, persistent saved board identity, permitted values and a compatible Tune with an independent apply blocker. These fixture signatures do not identify any user's Tunes.
- Mock and direct diagnostics conformance, conformance type and fixture checks, 206 backend service tests and 249 coordinator, store, compatibility and configuration tests passed. A 65-Tune library reports truncation at 64. A failed reader produces a partial export. Rust formatting and warnings-denied Clippy passed.
- All 47 runtime, Apple FFI and ABI, Android JNI, host and loopback tests passed with documentation checks in an isolated run. The change and both synchronized specifications passed strict validation. Integration uses simulated boards and shared Rust host boundaries.
