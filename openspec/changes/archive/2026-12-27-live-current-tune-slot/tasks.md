# Tasks

## 1. Normal Live View

- [x] 1.1 Add the slot and reuse Tune recognition and navigation in the row and gauge.
- [x] 1.2 Preserve configuration, profile previews and custom layout conversion.

## 2. Verification

- [x] 2.1 Check slot storage, touch and keyboard behavior, navigation and request traffic.

## Verification evidence

- Product store tests passed including settings and board profile reopen. Mock and direct conformance passed.
- 126 frontend tests passed. Svelte checks, build, lint, formatting and conformance type checks passed.
- Six Chromium and WebKit tests passed. Row and gauge selections survived reload. Tap and Enter opened Tunes without configuration requests. Holding opened configuration, including in the isolated profile preview.
