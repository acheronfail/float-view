# Tasks

## 1. Implementation

- [x] 1.1 Render the typed announcement fields and verify the existing spoken phrases and units.
- [x] 1.2 Integrate optional offline voice discovery, scoped playback, cancellation and readiness in the Linux host.

## 2. Verification

- [x] 2.1 Cover missing services and voices, refresh, timeout, interruption, concurrent work and lifecycle. Check both host modes and shared consumers.
- [x] 2.2 Check the installed speech service, desktop audio policy and preview path. Document setup and any unverified behavior.

## Verification

- The shared backend passed 222 tests. Linux passed 15 browser-host tests, 16 desktop tests and both isolated WebKit and notification checks. Both builds passed Clippy. Conformance type checking, restart and opt-in speech checks passed.
- The Linux host completed muted and 25% combined previews with Speech Dispatcher and eSpeak NG. Client disconnect produced a scoped cancellation and terminal event. A missing socket reported unavailable. Fake services covered voice fallback, recovery, deadlines, late events and shutdown.
- A concurrent silent music stream kept its volume. Desktop output was muted, so audibility and perceived loudness remain unverified. Other distributions and engines were not tested live.
