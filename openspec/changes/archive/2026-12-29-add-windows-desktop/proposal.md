# Proposal

## Why

Windows can connect to a board but still requires a browser and console. Riders need the native desktop experience, including optional OS services, recording with the window closed and a verified install from GitHub.

## What Changes

- Launch the shared frontend in WebView2, with a native Save dialog, theme integration, scoped navigation and failure recovery. Keep the browser workflow explicit.
- Supply native Windows location, desktop alerts and installed speech voices through existing OS effects.
- Retain one process on window close with tray activation, explicit Quit and recording-time sleep protection.
- Build an x64 per-user installer and portable ZIP and integrate both with the existing release workflow.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-hosts` gains Windows desktop, services and lifecycle behavior.
- `app-distribution` gains Windows packages, selection, verification and installation guidance.

## Impact

Windows Rust host and OS dependencies, loopback bootstrap platform, frontend platform typing, conformance, packaging, workflows, release tests and docs. Preserve shared policy, storage formats and the frontend request protocol. No new store, release publication, device firmware or alternate frontend.
