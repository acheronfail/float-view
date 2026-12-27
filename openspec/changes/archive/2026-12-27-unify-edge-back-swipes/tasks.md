# Tasks

## 1. Shared gesture

- [x] 1.1 Share Menu tracking and feedback with inward gestures from either edge. Verify thresholds, cancellation, feedback and modal layering with unit and browser coverage.
- [x] 1.2 Resolve guarded surface or nested route Back and remove the iOS slide. Verify both directions, focus, save failure, retained context and system Back in browser tests. Update simulator coverage.
- [x] 1.3 Verify curved starts, horizontal progress and scroll ownership for Back and Menu with unit and browser tests.

## 2. Integration

- [x] 2.1 Check frontend, conformance types, build, affected browser cases and strict specs.
- [x] 2.2 Run the updated `FloatViewLifecycleTests/testBackFromEitherEdge` on an iOS simulator. The release workflow compiles the app but does not run this UI test.

## Evidence

- All 845 frontend tests, Svelte check, production build, affected lint and formatting, and conformance TypeScript passed.
- Chromium exercised real touch events and WebKit replayed pointer streams. The Live dialog originally lost edge drags to browser panning. Both engines passed the revised touch handling, including system Back takeover.
- Both curved-start regression cases failed before the recognizer change and passed afterward. All 14 affected Chromium and WebKit checks passed on the updated build, including vertical scrolling, angled swipes, chart pinch and inspection, save guards and scroll restoration.
- The simulator test now opens Settings → About. An angled right-edge drag failed with pointer handling alone and with a touch listener added on pointer-down. Registering before touch-down passed the full test on an iPhone 17 Pro simulator, including both edges, non-activating gestures, scroll restoration and relaunch.
- The original 20 browser checks passed across Chromium and WebKit, including both edges, nested menus, protected prompts, save guards, motion, scroll restoration and session chart interaction.
- Strict validation passed for this change, app-navigation, all canonical specs and all archived task lists.
