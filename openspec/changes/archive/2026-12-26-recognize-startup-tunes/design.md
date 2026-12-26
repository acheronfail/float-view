# Design

## Context

The startup decoder already supplies complete portable values for ride history. Deferred observations have no editor identity.

## Goals / Non-Goals

Recognize Tunes without extra device requests. Preserve existing save, review and apply safety and storage.

## Decisions

Extend the paged Tune list with a current filter. Rust selects the existing compatible family and compares complete typed portable maps. Bind page results to the same observation and expose only matching IDs with summaries. Both hosts use this loopback service. Load editor data only for explicit actions.

## Risks / Trade-offs

Observation may become unavailable or stale. Reject mixed reads, clear indicators on invalidation and allow explicit refresh. External changes are visible after another board read.
