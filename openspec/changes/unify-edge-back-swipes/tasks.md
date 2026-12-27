# Tasks

## 1. Shared gesture

- [x] 1.1 Share Menu tracking and feedback with inward gestures from either edge. Verify thresholds, cancellation, feedback and modal layering with unit and browser coverage.
- [x] 1.2 Resolve guarded surface or nested route Back and remove the iOS slide. Verify both directions, focus, save failure, retained context and system Back in browser tests. Update simulator coverage.

## 2. Integration

- [x] 2.1 Check frontend, conformance types, build, affected browser cases and strict specs.
- [ ] 2.2 Run the updated `FloatViewLifecycleTests/testBackFromEitherEdge` on an iOS simulator. The release workflow compiles the app but does not run this UI test.

## Evidence

- All 838 frontend tests, Svelte check, production build, affected lint and formatting, and conformance TypeScript passed.
- Chromium exercised real touch events and WebKit replayed pointer streams. The Live dialog originally lost edge drags to browser panning. Both engines passed the revised touch handling, including system Back takeover.
- The Linux workspace has no Xcode or iOS simulator.
- All 20 browser checks passed across Chromium and WebKit, including both edges, nested menus, protected prompts, save guards, motion, scroll restoration and session chart interaction.
- Strict validation passed for this change, app-navigation, all canonical specs and all archived task lists.
