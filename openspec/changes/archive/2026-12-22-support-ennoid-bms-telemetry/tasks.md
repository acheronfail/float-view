## 1. Protocol and selection

- [x] 1.1 Pin synthetic replies and verify the exact release catalog against manufacturer images.
- [x] 1.2 Select the profile per generation and decode bounded values with route and ending checks.
- [x] 1.3 Verify telemetry admission, negative identities, malformed packets and recovery.
- [x] 1.4 Support verified 6.00 short replies without stock configuration or fictitious health readings.

## 2. Shared service and user interface

- [x] 2.1 Project unavailable sensors and ENNOID selection through the shared contract and mock.
- [x] 2.2 Render generic probes and route-specific guidance. Verify charging and temperature handling.
- [x] 2.3 Exercise standalone, forwarded and reused inventory scenarios with synthetic packets and check that only explicit direct requests start configuration.

## 3. Verification

- [x] 3.1 Run affected Rust, frontend, conformance and spec checks and record results.
- [x] 3.2 Close telemetry verification for the reported ENNOID setup using rider feedback and the protocol checks below.

## 4. Direct configuration

- [x] 4.1 Extract all four schemas and verify firmware reads, serialization, write acceptance and readback through emulation.
- [x] 4.2 Admit direct profiles through the shared editor and retain CAN isolation and sensor labels.
- [x] 4.3 Verify positive and negative service paths, editor interactions, conformance and specifications.
- [x] 4.4 Close direct configuration verification using rider feedback, emulated firmware writes and editor tests.

## Rider confirmation and verification limits

The project maintainer relayed that the rider confirmed the ENNOID support is working and accepted this result for tasks 3.2 and 4.4. This confirms the reported setup. The report did not separately document comparisons with VESC Tool on CAN and standalone Bluetooth, status and sensor mapping, locked-device refusal or persistence of a reversible edit after a power cycle. Those checks remain outside the recorded physical evidence.

## Initial telemetry evidence

- The discovery reply for XLITE-24-V4 6.05 matches the manufacturer fixture byte for byte after replacing the private UUID. The trace contains no command-96 response.
- [Synthetic replies](../../../../backends/fixtures/vesc-bms/ennoid.json) exercise 17 exact identities. The Rust decoder rejects every truncated prefix, wrong CAN ID and appended byte for each case.
- All 345 tests in the 22 affected Rust test binaries passed, including recovery on the preferred route and switching back to stock telemetry. Formatting and Clippy with warnings denied passed.
- Nine direct-service cases passed, including all four ENNOID layouts with no configuration traffic. Four more browser cases covered standalone settings and saved connections. Earlier startup timeouts cleared when rerun after compilation and Rust testing.
- 90 focused frontend tests, Svelte checks, lint, production build, direct and mock conformance, fixture type checks and six simulator tests passed. The overlay passed in Chromium and WebKit.
- Strict validation passed for this change, 46 canonical specs and 175 archived changes.

## Configuration evidence

- [Configuration vectors](../../../../backends/fixtures/vesc-bms/ennoid-configuration.json) match all 17 images pinned in [the identity catalog](../../../../backends/fixtures/vesc-bms/ennoid.json). In a Cortex-M4 emulator the firmware served four distinct schemas, with 23, 28, 29 and 30 serialized fields respectively. All images returned 24 as the default cell count.
- The production Rust codec re-encoded the defaults byte for byte and generated 630 edits across the four schemas, covering every field, enum choice and sensor mask including the unedited defaults. Replaying the applicable edits on each image produced 2,807 acknowledged writes and reads in synthetic RAM. Of these, 2,804 matched exactly. XLITE-12, XLITE-24 and XLITE-12-V2 on 6.00 returned two temperature sensors for a request of one with two monitoring ICs. The reported values round-tripped unchanged.
- All firmware handlers rejected a mismatched signature. The 6.02, 6.05 and 6.06 write guards also refused writes without an acknowledgement when their blocking flag was set in synthetic RAM. This does not establish actual PIN or lock behavior.
- All 333 tests across 19 affected Rust binaries passed, along with formatting, Clippy, 109 frontend tests, Svelte checks, frontend lint and build, fixture type checks and six simulator tests. Direct and mock conformance passed. All 11 direct BMS tests passed with unchanged timeouts after allowing the service to start outside the sandbox. They include wrong release and stock schema refusal, unacknowledged writes without retry, readback differences, exact packets and CAN isolation.
- Eight Chromium and WebKit cases passed, including the XLITE-24-V4 6.05 editor, sensor switches, firmware defaults and cancelled review. Strict validation passed for the active change, 46 canonical specs and 175 archived changes.
- The emulator used synthetic RAM. Hardware storage, power cycling, radio transport and peripheral calls were outside emulation.
