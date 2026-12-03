# Tasks

## 1. Implementation

- [x] 1.1 Add compatible settings defaults, strict updates and guarded temperature sliders.
- [x] 1.2 Add temperature admission, cadence and native speech rendering.

## 2. Verification

- [x] 2.1 Check settings, playback, native decoders and browser controls.
- [x] 2.2 Validate and sync specs, then archive the verified change.

## Verification

- Backend-service and product-store tests passed, including temperature selection, cooldown and supported settings defaults. Focused Clippy and formatting passed.
- Svelte checks, the mock-handler suite, the frontend build and Chromium/WebKit announcement browser coverage passed.
- Mock and direct announcement conformance passed, including wire telemetry for the Fahrenheit speech value.
- Apple speech request and adapter tests and Android speech request tests passed.
