# Tasks

## 1. Runtime qualification

- [x] 1.1 Separate protocol, schema and current-byte evidence and test its lifecycle and failure modes.
- [x] 1.2 Guard stationary edits and queued submissions independently of Tunes and other mutations.

## 2. Availability and verification

- [x] 2.1 Project separate Tune availability through the shared contract, mock and frontend and test the UI.
- [x] 2.2 Exercise the appended delay and rejected requests on verified and limited connections, including frame and readback checks.
- [x] 2.3 Run affected Rust, frontend, conformance, shared boundary, formatting and strict spec checks. Record evidence and limits.

## Evidence

- The Rust tests passed across 11 affected crates, including Apple FFI, Android JNI and loopback transport. Coverage includes stale generations, fresh cache hits, strict encode failure, signed zero changing bytes on re-encode, readback conflict and blocked Tune submissions. Formatting and warnings-denied Clippy passed.
- All 38 direct and CAN scenarios in `refloat-limited.direct.ts` passed. The modified 1.3.2 and limited 1.4.0 fixtures produced a single 284-byte settings payload with signature 1515515682. Only the final two bytes changed to 03 e8. The service required complete readback. Invalid current values, riding and active timeout produced no writes.
- Replayed the exact XML from the local fae1e426 package on the simulated 1.3.2 board with the extended stock current payload. Both routes passed the 1000 ms edit and unrelated-byte checks. This tests the existing protocol and codec with simulated values. It does not establish firmware semantics or physical interoperability.
- Mock and direct conformance, TypeScript, frontend check and build, 153 focused frontend tests, affected lint and formatting, and 12 Chromium/WebKit editor, compatibility and Tune browser cases passed.
- All 18 focused configuration and saved Tune cases passed, including cross-patch application and overwrite. Strict change and canonical spec validation passed.
