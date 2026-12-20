## 1. Ride review

- [x] 1.1 Clarify End ride and build the compact and expanded summary, unit formatting and chart links.
- [x] 1.2 Implement snapshot statistics in the shared reader, transport, client and mock, plus segmented elevation changes.

## 2. Verification

- [x] 2.1 Verify reader, contract, frontend calculations, mock and direct conformance.
- [x] 2.2 Check browser behaviour, layout, screenshots, formatting and strict specs.

## Evidence

- The frontend build, Svelte checks, changed-file lint and formatting passed, along with all 821 frontend tests.
- The four affected Rust crates passed formatting, warnings-denied Clippy and 303 tests. The two opt-in scale benchmarks stayed excluded.
- Mock and direct conformance covered the whole-snapshot read and energy parity. Chromium and WebKit exercised active refresh, lazy loading, retry, map filtering, pointer cancellation, touch and keyboard chart focus, and existing review interactions.
- Inspected the production UI with simulated rides at phone and desktop sizes, including both unit systems, light and dark themes and the End ride icon.
- All 44 contract method tests and strict validation of the change and both affected specs passed.
- On a physical iPhone, Web Inspector exercised the saved-session lists, summary, chart shortcuts, marker selection and visibility, grouped map pins and overlay switches. Live-only controls were covered in browsers.
