# Proposal

## Why

A swipe opens Board actions on Live, but the iOS edge gesture is disabled there. Users have to reach for Done to get back to their dashboard.

## What Changes

- Enable the existing interactive iOS Back gesture on Board actions and its dismissible views.
- Follow each view's existing close, cancellation and save behavior. Complete the slide when the live surface closes.
- Keep bare dashboard swipes, Android Back and other routes unchanged. Adding a second gesture recognizer or new navigation history is out of scope.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-navigation` extends iOS edge Back eligibility and animation completion on Live.

## Impact

Replace the route-only eligibility check in the frontend and cover the existing host bridge in browser tests. No new dependencies, cross-platform API changes, persistence changes or compatibility paths.
