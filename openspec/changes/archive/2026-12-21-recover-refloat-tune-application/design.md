# Design

## Context

The loopback server publishes snapshots and replies independently. A confirmed read can resolve while the previous snapshot still says readCurrent. A lost acknowledgement or verification can leave the board changed and clear trusted current values.

## Goals / Non-Goals

Keep one explicit confirmation per write and offer a read-only way to resolve uncertainty. Retain all backend authority, version rules and timeouts.

## Decisions

- Keep the dialog busy through a bounded wait only when the confirming read still appears pending. Recheck the original device, route, exact schema, reviewed values and all write gates. Abort on dismissal, destruction or replacement.
- Distinguish loss of trusted values from a replacement board. Keep the attempted and previously selected Tunes in memory for comparison. A recovery read updates the comparison or confirms a match and never submits a write.
- Add a closed event variant to diagnostics.report. Reuse the shared loopback dispatch for both native hosts, bounded incident storage and the existing configuration failure trigger. Keep timing reports independent. No OS or storage layout changes.

## Risks / Trade-offs

A missing snapshot blocks the write and requires explicit review. Diagnostic delivery is best effort and must never delay recovery. Simulate missing responses and both delivery orders without operating a physical board.
