# Design

## Context

The service sends typed speech, cancellation and readiness effects. Only the host knows which local synthesis engine is present. Linux also runs a browser development host without GTK.

## Goals / Non-Goals

Use the same speech implementation in both Linux modes. Preserve the single speech slot, monotonic deadline and independent recording and notification paths. No cloud TTS, bundled voices, system volume changes or new persistent preferences.

## Decisions

- Speak SSIP over a local Unix socket with standard Rust I/O and the existing rustix dependency. This avoids a required speech library, subprocess arguments containing telemetry and global cancellation. Respect local Speech Dispatcher configuration and its autospawn policy.
- Allow known offline modules only. Prefer the configured compatible engine and English language, with a deterministic installed fallback. No portable voice-settings pane is required.
- Keep discovery and synthesis off the BLE loop. Bound replies and waits, scope cancellation to our own client, correlate completion to the submitted message and drop stale work. Refresh at startup, on activation and on shared refresh requests.
- Render only closed typed fields in the order used on Apple and Android. Keep formatting separate from notification text.

## Risks / Trade-offs

Speech Dispatcher priority can drop an alert when accessibility speech takes precedence. The desktop audio server controls mixing and routing. SSIP offers no portable per-utterance music ducking request or hardware playback acknowledgement. Verify real delivery and cancellation and report audio-stack limits.
