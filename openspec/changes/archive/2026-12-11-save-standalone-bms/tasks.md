# Tasks

## 1. Saved standalone BMS

- [x] 1.1 Persist exact direct BMS identities in saved mode and publish their kind and existing alias.
- [x] 1.2 Add rename to the saved BMS view and distinguish saved BMS entries on Connect without adding them to Sessions.

## 2. Verification

- [x] 2.1 Exercise guest, save, rename, reset and saved reconnect through the shared service and frontend. Check that a BMS remains read-only and creates no ride.
- [x] 2.2 Run affected checks and capture screenshots of the user flow.

## Verification evidence

- Chromium and WebKit replayed a simulated direct VBMS32 through the shared Rust service. Guest did not save, Save and connect created one BMS record, rename survived a service restart, and reconnect skipped the prompt. Clearing the alias restored the Bluetooth name. The fixture received only identity and read-only BMS value requests.
- Store and service tests covered namespace separation, local-only fallback and preservation of an existing paused ride. Affected Rust, loopback and native boundary tests passed, with warnings-denied Clippy on the changed crates and loopback consumer.
- Frontend build, type checking, targeted ESLint and 57 focused frontend tests passed. Conformance TypeScript, direct contract and mock contract checks passed. Captured eight mobile-viewport screenshots from the Chromium replay.
- The change and canonical spec validated. The canonical spec retained two existing long-requirement warnings, with no new warnings.
