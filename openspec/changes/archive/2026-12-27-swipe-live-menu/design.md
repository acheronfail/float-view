## Context

The connected route already owns the header menu and the host selection feedback bridge. Native iOS edge Back is disabled at this root.

## Goals / Non-Goals

Support one-handed access across all three views. Keep nested Back, Android system gestures and dashboard editing unchanged.

## Decisions

Use one shared pointer observer with early axis locking and vertical browser panning. Include the viewport gutters so iOS edge touches use the same indicator and release gate. Reuse the existing menu command instead of simulating a click or installing another host navigation handler.

## Risks / Trade-offs

Child controls capture pointers and Custom handles some scrolling manually. Observe before child handlers, retain their cancellation paths and test drags starting on widgets. Cancel stale input on lifecycle or view changes. Browser tests can exercise both viewport edges but cannot establish device haptic feel.
