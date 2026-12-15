# Tasks

## 1. Release history

- [x] 1.1 Require a stable ancestor before preview, tagging, preparation and publication. Remove first-launch version and release-note fallbacks.
- [x] 1.2 Update the operator instructions and retire the completed cleanup and launch requirements.

## 2. Verification

- [x] 2.1 Exercise missing and unrelated tags, normal numbering, notes, confirmations and publication in isolated repositories.
- [x] 2.2 Validate the release tooling and OpenSpec artifacts and check the canonical distribution spec.

## Evidence

- All 67 release-script tests passed with local fixtures, including failure before prompts and publication requests when stable history is absent.
- Strict TypeScript checks passed for the affected scripts and tests. A read-only preview selected `v1.6.3` from `v1.6.2`.
- The change and synchronized `app-distribution` spec passed strict validation. No live publication was attempted.
