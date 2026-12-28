# Proposal

## Why

Riders can miss speech. Local notifications can show the same ride information without filling notification history with repeated warnings.

## What Changes

- Offer independent Spoken alerts and Notifications switches in Ride alerts. Request OS access on notification opt-in and offer settings recovery.
- Mirror automatic events and update separate battery voltage and temperature notifications in place.
- Show a full-width Alert log row with the latest alert and access to current-ride history in the Live menu, retained across reconnects and WebView recreation.
- Exclude speech tests, remote push, new thresholds and changes to logging content.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-navigation` names the existing destination Ride alerts.
- `ride-announcements` gains optional local notifications and a current-ride history with expandable consecutive repeats.

## Impact

Add speechEnabled (default true) and notificationsEnabled to complete settings writes, default missing stored notification values to false, update the mock and conformance suite, and extend Rust effects and both native executors. Add a latest entry ID to snapshots and an authenticated announcements.history read. No new dependencies or obsolete paths.
