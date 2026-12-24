# Design

## Context

An activity can survive reconnect and the OS can display an older snapshot. A label alone cannot establish write eligibility.

## Goals / Non-Goals

Support authenticated interaction without foreground navigation. Retain the existing scheduler, command and confirmation semantics. No new public endpoint, storage or firmware support.

## Decisions

- Project a specific target and connection identity from Rust. Recheck on a closed native interaction fact, then dispatch the standard package operation. This avoids both a second writer and a WebView dependency.
- Use a shared LiveActivityIntent and the running app owner. Bind each button to a short-lived presentation identity and expire the inline disable warning. No queued actions on cold start.
- Coalesce readings as before but submit action changes immediately. Keep older ActivityKit content decodable and informational.

## Risks / Trade-offs

iOS controls authentication, rendering and background execution. Reject stale taps even if the OS has yet to redraw. Verify app and extension builds, simulated presentation and physical background interaction separately.

A regression test reproduced a queued disable after riding telemetry. Recheck pending control ownership and the existing idle requirement at the shared scheduler write boundary so the same race is closed for every caller.
