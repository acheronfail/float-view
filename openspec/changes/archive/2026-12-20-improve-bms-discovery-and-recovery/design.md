# Design

## Context

The shared coordinator can reuse a controller inventory or probe CAN separately. Both routes need the same identity rules. Native hosts transport the same snapshots and schedule one-shot timers.

## Goals / Non-Goals

Explain unsupported CAN devices and reduce failed reads while preserving board readiness, direct-device admission and existing storage. No new commands or hardware support.

## Decisions

- Separate structural CAN parsing from telemetry admission. Recognize BMS hardware and exact VBMS32 custom modules only. Keep supported selection authoritative and report unsupported candidates only when none qualify or the preferred node is unsupported.
- Reuse bounded candidates with an explicit unsupported status. Clear stale values in that view. Avoid inferring a BMS from arbitrary names or conflating absence with incompatibility.
- Schedule a single next read after decoding. After three failures double the wait up to 30 seconds. Reset on success or a new generation.

## Risks / Trade-offs

Recovery can take an extra 30 seconds. Unrecognized layouts remain unclassified. Direct unsupported endpoints retain existing connection handling. Tests cover both inventory paths, failure transitions, the shared wire state and rendered guidance.
