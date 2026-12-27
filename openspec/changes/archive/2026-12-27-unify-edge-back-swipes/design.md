# Design

## Context

The dashboard already recognises horizontal touch drags. The iOS recognizer separately captures the viewport and requests Back through a script message.

## Goals / Non-Goals

Share the gesture and feedback across WebViews. Retain ordinary route transitions and Android system Back. Leave product operations and browser history unchanged.

## Decisions

- Reuse the dashboard pointer recognizer and themed indicator. Remove the competing iOS recognizer, snapshots and acknowledgement bridge. A shared recognizer avoids duplicating thresholds and feedback in host code.
- Wait through small ambiguous movements. Compare displacement from touch-down on both axes before claiming a swipe. Yield permanently to clear vertical travel or browser cancellation. Use a cancellable touch move to reserve a horizontal swipe before WebKit starts panning. Pointer events still own feedback and release, measuring progress along the horizontal axis alone.
- Choose the top registered dismissal or the route's explicit return link. Check the same target on release. System Back retains its additional primary destinations.
- Show feedback above modal dialogs and preserve control drags and scrolling. Keep dangerous connection exits and mandatory screens ineligible.

## Risks / Trade-offs

- Browser gesture cancellation varies by engine. Exercise touch streams in Chromium and WebKit, and adapt the simulator test to both edges.
- A slide can overlap a route change. Cancel on interruption and leave asynchronous validation with the existing close handler.
