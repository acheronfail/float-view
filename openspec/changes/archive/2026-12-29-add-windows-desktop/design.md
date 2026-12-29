# Design

## Context

The Windows browser host already owns a Rust service, WinRT BLE and a per-user storage lease. The Linux and Mac hosts use the same frontend with native file presentation. CI already selects and verifies platform assets before publication.

## Goals / Non-Goals

Bring the Windows desktop to the same workflow from launch through recording, export and Quit. Keep the explicit browser mode and cross-build path. Preserve storage, shared thresholds and mobile policy. Exclude a Windows Store submission, self-updates, new signing identities and cloud speech.

## Decisions

- Use Win32 through the existing Windows bindings and WebView2 COM bindings for generated interfaces and callbacks. Use the system Evergreen Runtime, keeping browser servicing outside Float View. The UI apartment owns only desktop resources and one replaceable view. The service driver runs on a separate worker. Keep the existing authenticated loopback interface and add a Windows desktop bootstrap value.
- Keep native access, bounded event queues and OS operation lifetimes in the host. Map location authorization, coordinates and speech completion to existing facts. Keep the service responsible for requests, thresholds, settings, speech scheduling and recording. Use Windows location, notification and speech facilities with no separate runtime service.
- Reuse the Linux speech worker in the desktop driver crate for bounded admission, deadlines, cancellation and completion. Keep Speech Dispatcher and Windows offline voice selection and playback in their respective hosts. Prefer the system English voice and otherwise an installed English fallback.
- Resolve activation before opening storage. A session-local owner handles tray commands and a recording-only sleep request. Rotate the listener when replacing a window. Keep a route to Quit even when tray support fails.
- Embed the existing icon and version metadata. Use an MSVC build for the distributable so the loader is linked in. A per-user installer owns shortcuts and uninstall, while the portable ZIP needs no installation. Neither owns recordings. Reuse the existing version and attempt calculations and build from the common frontend artifact.

## Risks / Trade-offs

Windows policy and device availability vary. Exercise denial and unavailable paths, distinguish software fixtures from actual OS and sensor observations, and avoid retaining private data in evidence. UI callbacks can race close and reopen. Keep stale resources scoped and bound test and production work. Exercise packaged launches away from the checkout before enabling publication.
