# Design

## Context

The library compares only the selected Tune. Saved summaries omit values and the service owns family compatibility.

## Goals / Non-Goals

Share verified matches between Live and Tunes. Preserve write review, deferred configuration admission and existing storage.

## Decisions

Use the filtered library, comparing portable values using review equality. Scope recognition to the board, route and current read. Reuse the shared action catalog and Tunes overlay for the optional widget.

## Risks / Trade-offs

Bound lookup and discard stale results. A fresh library read can detect external changes without continual radio polling. An incomplete comparison cannot establish Custom.

Live uses the service's current values once available. A visible saved widget can request deferred configuration once per connected route. Other dashboards retain deferred loading. Lookup requests saved values sequentially, so large compatible libraries take longer to recognize.
