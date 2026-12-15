## 1. Exact history and consumers

- [x] 1.1 Share the series threshold calculation with the reader and return automatic gaps on bounded pages through the shared endpoint.
- [x] 1.2 Validate the column and use it for energy charts across pages while preserving explicit settings and counter behavior.
- [x] 1.3 Align mock series and pages with session cadence, phase and pruning resolution.

## 2. Verification

- [x] 2.1 Cover phase changes, pruned rides, threshold overrides and pagination with focused Rust and frontend tests.
- [x] 2.2 Check frontend types and build, shared endpoint conformance on mock and direct targets, and strict OpenSpec validation.

## Verification evidence

- Tests and Clippy passed for the history kernel, SQLite reader, backend service and loopback server. A reader fixture compares the same ride before and after pruning, with a gap at the page cut.
- Frontend lint, 78 focused tests, type checking and production build passed. Energy and footpad checks passed in Chromium and WebKit.
- Conformance TypeScript, the direct suite and 15 focused contract, vector, field, load and battery tests passed. Apple and Android use the same Rust HTTP handler without platform-specific sample decoding.
