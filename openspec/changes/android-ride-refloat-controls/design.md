# Design

## Context

The existing foreground service renders the Rust live activity projection once per second. Transport generations can change during a single ride. Android may show a standard notification even when promotion is requested.

## Goals / Non-Goals

Offer the same balancing changes and warning as iOS through standard actions. Preserve dismissal, logging and telemetry. Leave eligibility, pending writes and confirmation by telemetry in Rust.

## Decisions

- Decode the optional direction and transport generation as one offer. Preserve its identity through consecutive eligible updates so a brief revocation between renders invalidates taps.
- Hold one in-memory interaction in the foreground service. Use a fresh opaque intent identity per step, immutable explicit intents and a monotonic timeout. Reject outdated steps on receipt and check the current offer again on the shared executor before sending the existing live activity tap fact.
- Require system authentication on API 31+. On older systems hide controls while locked and reject locked taps. Keep Disconnect separate and retain standard text layout for promotion eligibility.

## Risks / Trade-offs

System UI controls visibility and truncation. Inspect default and larger fonts on an emulator and verify the locked background path on physical Android hardware. A lost or delayed update must fail closed. Removing the Android actions leaves existing storage and other hosts intact.
