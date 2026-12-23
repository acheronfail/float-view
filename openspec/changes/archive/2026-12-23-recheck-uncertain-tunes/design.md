# Design

## Context

A lost acknowledgement or verification can leave new settings on the board. A post-window configuration failure may share an incident with earlier work and lose transmission evidence.

## Goals / Non-Goals

Resolve uncertainty once using authoritative current values. Preserve all write gates, manual fallback, data formats and diagnostics bounds. No automatic write retry or automatic check after reconnect.

## Decisions

Use the existing Tune review and fresh read path, retaining the reviewed base for comparison. Discard stale replies. Distinguish an observed match from confirmed write success. Prioritize recent transmission and recovery evidence during coalescing. Identify CAN scans from typed scheduler context so ordinary scan duration does not cause a delay incident.

## Risks / Trade-offs

A busy or replaced board may prevent recovery. Leave manual checking available when safe. A full incident may lose older context, so disclose clipping. Keep true timeouts visible.
