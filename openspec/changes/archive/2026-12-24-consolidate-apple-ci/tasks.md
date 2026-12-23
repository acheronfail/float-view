# Tasks

## 1. Scheduling and packaging

- [x] 1.1 Queue runs, suppress superseded and tagged nightlies, document selection and test preparation and publication.
- [x] 1.2 Share one verified Linux frontend and combine direct packaging. Check workflow selection, local recipes and HTML reuse.

## 2. Apple delivery

- [x] 2.1 Combine uploads while retaining distinct receipts and failure isolation. Exercise both platform orders and single-platform dispatch.
- [x] 2.2 Handle proven first transport and completed or uncertain retries. Test fake Apple and job histories and document recovery.

## 3. Integration

- [x] 3.1 Run release tooling checks, workflow validation, diff review and strict spec validation. Record limits of local verification.

## Verification

- All 69 Node and 109 Python release tests passed, including independent delivery failures, single-platform dispatch, prior attempts, processed receipts and nightly selection.
- Evaluated 576 combinations of signing results, requested actions, the Mac upload switch and cancellation against the workflow expressions locally.
- A Linux RC frontend build passed the single-file and iOS legal text checks. Exercised the workflow restore with a simulated download, checked digest rejection and reused the HTML through `just build` without frontend dependencies.
- Actionlint 1.7.12 passed with two unsupported constructs checked separately against [workflow concurrency](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#concurrency) and the [Xcode runner inventory](https://github.com/actions/runner-images/blob/main/images/macos/xcode-27-arm64-Readme.md). The Mac command explicitly requests both architectures supported by the [Xcode 27 SDK](https://developer.apple.com/documentation/Xcode-Release-Notes/xcode-27-release-notes).
- Checked read-only GitHub job metadata for a cancelled, unassigned upload. No workflow dispatch, native Mac execution, signing, notarization or live delivery was performed. Observe the first hosted build for actual timing and native compatibility.
