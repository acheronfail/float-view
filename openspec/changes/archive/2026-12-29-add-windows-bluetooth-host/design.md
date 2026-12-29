# Design

## Context

The shared service already owns transport policy, recording and browser downloads. Linux owns BlueZ and its desktop integrations. The current filesystem code depends on Unix free space queries, directory sync and link metadata.

## Goals / Non-Goals

Support x64 Windows development from Linux, a local browser and native Windows BLE. Preserve the current frontend, storage format and other platforms. Desktop UI, location, speech, installer and release changes are separate work.

## Decisions

- Use the existing Rust process and loopback server directly. Keep unsupported integrations unavailable and the Windows build independent of GTK. Share the Rust host timer and observation plumbing where it avoids duplicate behavior.
- Use Microsoft's windows bindings for BLE and radio access instead of another transport abstraction. Keep one cancellable connection attempt, serialized operations and bounded per-owner callback queues. Retain the OS address type for reconnect and keep discovery filtering in the service.
- Isolate Windows filesystem calls in a small shared helper using windows-sys for write-through publication, link metadata and available space. Keep Unix persistence guarantees and baseline 100 unchanged. Reuse bundled SQLite and the existing shutdown signal dependency.
- Cross-build with the GNU Windows toolchain. Confirm native Windows operation separately, including MSVC, permission behavior and the physical fixture.

## Risks / Trade-offs

WinRT callbacks can outlive a subscription. Separate ownership and bounded queues must prevent stale delivery. Cross-compilation cannot establish Windows driver access, actual writes or durable storage behavior on Windows.
