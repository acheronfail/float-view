# Tasks

## 1. Source fixtures and codec

- [x] 1.1 Add independent fixtures from the pinned firmware sources for both profiles, including compressed schema, signature, complete current/default payloads, full writes, and acknowledgements. Verify the schema fingerprints, field order, and full value round trips against the firmware encoders.
- [x] 1.2 Use the shared custom-config codec for both profiles. Test scaled and automatic float encodings, string byte limits, ordered groups and headings, rejected schema mismatches, and malformed values. Run the affected Refloat codec tests after shared changes.

## 2. Shared runtime and contract

- [x] 2.1 Add the direct-only BMS configuration lifecycle to the existing coordinator and scheduler. Verify direct routing, serialized polling and config requests, on-demand configuration, acknowledgement followed by readback, differing or missing readback, and rejection for stale, board, or CAN-BMS requests.
- [x] 2.2 Add the authenticated methods and snapshot summary to the TypeScript contract, shared server, and mock. Verify bounded pages, complete typed values, generation-scoped writes, and equivalent readback results or stable errors in mock and native replay.

## 3. BMS editor

- [x] 3.1 Add **Configuration** to **BMS actions** and share the existing overlay and configuration editor with Refloat. Verify the existing interaction pattern on both views, including sections, search, help, read and default actions, write review, and confirmation. Cover saved and guest access, attached-BMS menu exclusion, full field visibility and editability, readback differences, and disconnect recovery. Exercise touch, non-primary pointer, and keyboard activation.
- [x] 3.2 Add direct-connection guidance at the bottom of the board-connected BMS sheet and a shortcut to the same editor below standalone BMS telemetry. Verify the shortcut's pointer and keyboard activation and focus restoration.

## 4. Integration verification

- [x] 4.1 Run the affected Rust, native-boundary, frontend, and canonical conformance checks, including the existing BMS telemetry and Refloat configuration regressions.
- [ ] 4.2 On directly connected hardware for each admitted firmware family, compare the available settings and limits with VESC Tool. Verify schema, current/default reads, a reversible write with readback, explicit reread after reconnect, and verified restoration. Exercise the direct BLE paths on the affected native hosts and record the actual coverage and evidence under the repository's physical-checkpoint guidance.

## Workflow follow-up

- Sync and archive after implementation and required checks pass.

## Verification evidence

- Direct shared-service replay matched both firmware encoders byte for byte, covered the schema mismatch, UTF-8 string bounds, a lost acknowledgement, reconnect invalidation, and confirmed that CAN-attached BMS access remains telemetry-only.
- The affected shared Rust, loopback transport, Apple FFI, Android JNI, and host tests passed on Linux. Affected Clippy checks passed with warnings denied. The production frontend build, frontend and conformance type checks, and 86 focused frontend tests passed.
- Chromium passed the BMS configuration flow, saved-BMS reconnect, and both existing Refloat editor cases. Mobile-sized captures show the standalone menu, Charging and Bluetooth sections, write review, and differing readback.
- Chromium verified the attached BMS guidance and the standalone shortcut, including touch, keyboard, right-click and drag rejection, and focus restoration on close.
- Direct BLE configuration and verified restoration remain open for each admitted firmware family on the affected native hosts. The local checks had no connected BMS hardware. WebKit playback was unavailable on this Linux host because the installed browser could not load `libicudata.so.76`.
