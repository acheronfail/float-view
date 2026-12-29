# Design

## Context

The Linux host currently opens a checkout file at runtime. The existing release workflow prepares a single frontend, selects platforms from the source commit and publishes only after all selected jobs succeed.

## Goals / Non-Goals

Use one production binary and shared desktop resources for x86-64 Linux. Keep developer launch modes, user data and cross-platform contracts intact. No store uploads, autoupdater or new application framework.

## Decisions

- Embed the checked frontend for release builds. Keep debug builds independent of the generated asset at compile time. Build on an older glibc baseline for compatibility.
- Stage common icons, launcher, version, build identity, licences and AppStream metadata. Export a single-file Flatpak on a GNOME runtime and a Type 2 AppImage with a pinned runtime. Use an isolated build environment to collect runtime dependencies.
- Limit Flatpak access to required desktop and hardware interfaces. Keep host speech optional and respect sandbox-specific storage. Test using temporary installations without changing the user's existing application data.
- Extend the existing selection and publication logic with one Linux pair, including fork artifacts and retry-specific downloads. Keep signing and publication privileges out of the build job.

## Risks / Trade-offs

WebKit subprocesses and sandbox permissions differ by format. Validate rendering, Bluetooth and background operation from the actual downloads. Keep dependency notices, validate bundle contents and document prerequisites. Test GitHub behavior locally without online mutations.
