# Design

## Context

The shared catalog transaction already marks owned sessions pending, removes the board and clears a matching auto-connect selection. Synchronous file cleanup can fail after the transaction commits.

## Goals / Non-Goals

Make the transaction the success boundary on both hosts. Preserve validation, exclusive leases, reader safety and the supported storage baseline. Keep standalone session deletion and the wire shape unchanged.

## Decisions

Signal the existing process maintenance loop after commit. It already records classified cleanup failures and respects leases. Rearm failed work and delay repeat attempts to bound polling and diagnostics. Keep pending rows authoritative across restart. Return early for a valid absent ID so a repeated request cannot mutate settings, run auto-connect or publish a second deletion.

## Risks / Trade-offs

Disk usage can outlast visibility. Test failure before commit, reader release, cleanup failure and recovery. Preserve path checks and startup validation. Avoid a new job table, background thread or host callback.
