# Design

## Context

The shell publishes a boolean to the iOS edge recognizer. The existing native snapshot follows the drag and slides away when the frontend acknowledges success. Today only routed returns can succeed.

## Goals / Non-Goals

Keep the existing host bridge, snapshot, reduced motion and gesture arbitration. Do not create routes for temporary panels or change the system Back destination on Live.

## Decisions

- Distinguish Live surface dismissal from routed Back at dispatch. Restrict eligibility to Board actions and their views so ordinary dashboard gestures remain available and connection prompts cannot disconnect by swipe.
- Resolve the top surface through shared dismissal. Await its own close handler and check the outgoing surface after rendering before acknowledging the slide. Immediate success would hide failed saves. Always settling back would make a successful dismissal look cancelled.

## Risks / Trade-offs

- A surface may disappear during the gesture. Recheck at release and never fall through to route navigation for a Live edge dismissal.
- Outgoing transitions retain DOM temporarily. Treat inert layers as closed and preserve guards for active layers.
