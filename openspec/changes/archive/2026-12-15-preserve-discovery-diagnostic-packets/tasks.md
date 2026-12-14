# Tasks

## 1. Discovery diagnostics

- [x] 1.1 Record exact classified discovery payloads and distinguish rejected replies without changing discovery decisions. Verify packet classification and route rejection in coordinator tests.
- [x] 1.2 Update report and Settings disclosures. Verify exported bytes and report correlation in the backend service and check the frontend export flow.
- [x] 1.3 Run affected Rust crate and frontend checks and validate the OpenSpec change.

## Verification

The coordinator, backend service and application runtime tests passed, including the ZIP round trip for exact firmware, CAN inventory and route verification packets. Clippy passed with warnings denied. The frontend check, build, diagnostics unit tests and Chromium export test passed. WebKit could not launch on this host because its Playwright build requires `libicudata.so.76`. The change and canonical spec validated without issues.
