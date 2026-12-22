# Design

## Context

The scheduler starts a reply clock at dispatch. The service starts its wait before queueing. Loopback and client timers also cover delivery.

## Goals / Non-Goals

Make the time allowed at each layer easy to inspect. Keep transport, polling, freshness, cancellation and mutation authorization unchanged.

## Decisions

- Group reply limits in the existing scheduler. Keep the shorter telemetry and discovery limits because a single global timeout would delay recovery. Keep one-way intent and freshness checks separate from reply waits.
- Share operation budgets between Rust and TypeScript. Check that each covers the relevant board phases. Give loopback and clients delivery time beyond the service budget. A generic socket timeout cannot express a longer schema transfer.
- Keep the control confirmation window measured from submission. Extra time at the service boundary cannot authorize a stale control. Keep permission prompts separate from board replies.
- Keep explicit test overrides. Use the same defaults in the app and conformance client. No new dependencies, protocol messages or storage changes.

## Risks / Trade-offs

Longer waits can occupy a pending slot. Preserve admission bounds, disconnection cleanup and independent reply limits. Scheduling allowance is finite and cannot guarantee completion under arbitrary contention.
