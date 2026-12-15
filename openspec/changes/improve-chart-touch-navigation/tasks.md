## 1. Touch navigation

- [x] 1.1 Replace modes with persistent tap and scrub, double-tap and combined two-finger pan and zoom. Preserve vertical scrolling, map control and desktop input.
- [x] 1.2 Add the shared zoomed timeline with range handles, pan, jump, overview and reset.
- [x] 1.3 Add optional mobile selection haptics for markers and faults.

## 2. Verification

- [x] 2.1 Check frontend types, formatting, lint, focused units, build and browser interactions, including map filtering and Current ride.
- [ ] 2.2 Verify mobile host integration with Apple and Android build and test tools.
- [x] 2.3 Validate the change and review the diff.

## Verification notes

- Focused session and feedback unit tests passed (172 tests). Svelte checks, production build, affected Prettier and ESLint checks and conformance TypeScript passed.
- All 30 browser cases passed across Chromium and WebKit. These included pinch and pan, double taps, timeline controls, pinned inspection, scrolling, map filtering, Current ride, input cancellation and single feedback delivery. The browser checks cannot establish whether a phone produces a pulse.
- Strict OpenSpec checks passed for this change, the canonical specifications and the archive. The diff passed whitespace checks.
- Pending host checks require the iOS SDK and Xcode, plus Android SDK 36 and a configured JDK. This Linux workspace has no Xcode or Android SDK. The Android test recipe stopped before Gradle started because Java was unavailable on PATH. Verify the native builds and selection feedback on supported phones.
