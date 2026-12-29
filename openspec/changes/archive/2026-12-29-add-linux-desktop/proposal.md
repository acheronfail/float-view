# Proposal

## Why

Linux has a working BlueZ service but regular use still needs a separate browser. The desktop should own its window and present ride alerts through the user's desktop.

## What Changes

- Launch a native Linux WebView by default and retain the browser entry for development and physical conformance.
- Present exports and deliver shared ride notifications through Linux desktop services.
- Assess available location acquisition and permission support. Do not request the developer's location during checks.

Non-goals include distribution packaging, speech, a background daemon and new settings or storage formats. Reuse the existing frontend, BlueZ host and notification effects. No separate browser launcher is needed for normal runs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-hosts` gains Linux desktop presentation and OS capability handling alongside its existing browser mode.

## Impact

Linux UI dependencies, build and launch paths, bootstrap presentation mode and desktop verification. No changes to product methods, stored data or existing mobile and Apple behavior.
