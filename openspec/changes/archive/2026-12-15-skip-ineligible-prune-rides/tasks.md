## 1. Eligibility

- [x] 1.1 Skip incompatible and unchanged rides in batch pruning, testing storage, recovery and error handling.
- [x] 1.2 Align preview and execution counts across the shared service, contract and mock.

## 2. Confirmation

- [x] 2.1 Show counts and savings and disable empty confirmation with browser coverage.
- [x] 2.2 Verify Rust, frontend, mock and direct conformance and OpenSpec.

## Verification

- Rust workspace passed 757 tests with 7 ignored, including host bindings, mixed resolutions, unchanged samples, corrupt history and restart. Affected crate formatting and workspace Clippy with warnings denied passed.
- Frontend type checks, build, changed-file lint and 82 focused tests passed. Chromium and WebKit verified mixed, all-skipped and empty previews, revised targets, retry, cancellation and restart.
- Conformance type checks, full mock and direct runs and both ride-continuity scenarios passed. The mock models estimated sample counts. Rust tests verify the stored rows and revisions.
- The change and canonical contract validated. All length warnings were on unchanged requirements.
