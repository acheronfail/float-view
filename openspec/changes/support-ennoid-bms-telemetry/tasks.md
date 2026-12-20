## 1. Protocol and selection

- [x] 1.1 Pin synthetic replies and verify the exact release catalog against manufacturer images.
- [x] 1.2 Select the profile per generation and decode bounded values with route and ending checks.
- [x] 1.3 Verify telemetry-only admission, negative identities, malformed packets and recovery.
- [x] 1.4 Support verified 6.00 short replies without stock configuration or fictitious health readings.

## 2. Shared service and user interface

- [x] 2.1 Project unavailable sensors and telemetry-only selection through the shared contract and mock.
- [x] 2.2 Render generic probes and read-only guidance. Verify charging and temperature handling.
- [x] 2.3 Exercise standalone, forwarded and reused inventory scenarios with synthetic packets and check configuration exclusion.

## 3. Verification

- [x] 3.1 Run affected Rust, frontend, conformance and spec checks and record results.
- [ ] 3.2 Verify real firmware interoperability against VESC Tool readings on CAN and standalone Bluetooth, including status and sensor mapping.

## Evidence

- The discovery reply for XLITE-24-V4 6.05 matches the manufacturer fixture byte for byte after replacing the private UUID. The trace contains no command-96 response.
- [Synthetic replies](../../../backends/fixtures/vesc-bms/ennoid.json) exercise 17 exact identities. The Rust decoder rejects every truncated prefix, wrong CAN ID and appended byte for each case.
- All 345 tests in the 22 affected Rust test binaries passed, including recovery on the preferred route and switching back to stock telemetry. Formatting and Clippy with warnings denied passed.
- Nine direct-service cases passed, including all four ENNOID layouts with no configuration traffic. Four more browser cases covered standalone settings and saved connections. Earlier startup timeouts cleared when rerun after compilation and Rust testing.
- 90 focused frontend tests, Svelte checks, lint, production build, direct and mock conformance, fixture type checks and six simulator tests passed. The overlay passed in Chromium and WebKit.
- Strict validation passed for this change, 46 canonical specs and 175 archived changes.
- The remaining field check requires a real values reply and comparison with VESC Tool, including the cell count, balancing, temperatures, charge state and route. No hardware was available.
