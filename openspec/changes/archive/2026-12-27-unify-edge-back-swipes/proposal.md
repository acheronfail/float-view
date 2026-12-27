# Proposal

## Why

The native iOS Back slide moves the entire screen and only works from the left. Riders want the compact Menu feedback and an equally reachable gesture for either hand.

## What Changes

- Use an inward drag from either edge to go Back on nested pages and dismissible surfaces throughout the app.
- Allow curved thumb movement for both Back and Menu while preserving vertical scrolling.
- Keep the dashboard's anywhere-to-open gesture, Android system Back, normal controls and all save guards.
- Remove the iOS snapshot transition and its dedicated bridge. No new routes or changes to destructive or mandatory prompts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-navigation` replaces iOS-only edge Back with shared touch navigation.

## Impact

Shared frontend, iOS WebView, browser coverage and iOS UI tests. No backend contract, persistence or dependency changes.
