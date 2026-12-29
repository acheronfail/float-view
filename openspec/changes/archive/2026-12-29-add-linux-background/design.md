# Design

## Context

The Linux worker already owns OS effects and consumes the shared connection and recording status. The current GTK loop stops it when the window disappears.

## Goals / Non-Goals

Keep the process and worker independent of disposable windows. Reuse the shared service, desktop session bus and existing dependencies. Avoid a daemon, elevated permissions, system configuration, public API changes or changes to browser development.

## Decisions

- Register a GTK application before opening storage. Forward subsequent launches to the primary instance. Keep the main loop alive with an application hold, release the WebView and listener on close and recreate them on activation. Keep a visible native Quit action and support Ctrl+Q.
- Export a StatusNotifierItem and D-Bus menu using GIO. Track the watcher so late availability and shell restarts work. Expose only generic status and actions.
- Use the shared recording fact for a bounded worker that requests suspend only through the desktop portal, with a logind sleep inhibitor fallback for missing interfaces. Release on stop and shutdown. Do not override an explicit refusal.

## Risks / Trade-offs

Tray support and power policy vary. Activation must remain independent of tray availability. Failed or delayed calls must not stall BLE or retain a stale inhibitor. Preserve active file-copy leases and complete cancelled presentations. Check with an isolated desktop session and real BLE, using disposable app data.
