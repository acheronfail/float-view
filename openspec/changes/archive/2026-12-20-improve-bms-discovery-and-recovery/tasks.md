## 1. Recovery

- [x] 1.1 Implement bounded retry delays for failed reads and test malformed responses, timeouts, recovery and reset.

## 2. Discovery and presentation

- [x] 2.1 Recognize unsupported CAN identities in both discovery paths and test routing, limits and privacy.
- [x] 2.2 Update shared status, mock and conformance coverage and show actionable guidance in the live overlay.

## 3. Verification

- [x] 3.1 Verify affected Rust crates and consumers, frontend, browser, mock and direct conformance, formatting and specs.

## Evidence

- Rust discovery, identity, scheduling, coordinator and backend service suites passed 300 unit and integration tests. The final discovery rerun also passed. Formatting and Clippy with warnings denied passed.
- Both direct-controller and gateway scenarios showed a single CAN firmware probe, no values or configuration requests to the unsupported node and a ready board. Mock and direct conformance plus all five BMS direct scenarios passed.
- 62 focused frontend tests, Svelte checks, production build, ESLint, Prettier, conformance TypeScript and Chromium/WebKit live and saved BMS coverage passed.
- Both native hosts reuse the same service, JSON and one-shot timers. No C/JNI or OS behavior changed. These checks exercise simulated identities and make no new hardware support claim.
