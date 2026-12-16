# Design

## Context

On a long ride nearly all Energy latency was spent fetching sequential pages. Each opened an independent reader and performed a database integrity check.

## Goals / Non-Goals

Target under 500 ms for the initial Energy query and under 100 ms on repeat zooms on the connected reference ride. Keep accounting, continuity and inspection semantics. No migration or changes to recording.

## Decisions

Extend series with optional bounded energy intervals. The server reads the exact published counters once, accumulates from session zero and reduces the visible intervals before transport. Use the existing first/min/max/last reducer. Keep one bounded, immutable cumulative index for fast seeks on repeated windows. Stream oversized inputs within the existing Energy limit. The mock remains a software reference.

Start the visible Energy request before repainting the new viewport. Keep the existing bounded review cache for completed windows within one unchanged plot, cancelling pending reads on range changes. Replace immutable location arrays as a unit. Use fast gzip for loopback responses and optimize the database, reducer and compression hot paths in native debug builds.

Keep independent connections and cancellation. Reuse successful full integrity checks only for unchanged database and WAL identities under the server's read cache. Validate schema, committed boundaries and new file states. Cache no file handles. Keep writes and standalone opens on the full validation path.

## Risks / Trade-offs

Memory is bounded by one retained index plus admitted workers. Source changes and missing identity information force fresh work. A cold window may read more rows to prepare future zooms. Test cache invalidation, stale snapshots, resets, excluded intervals and timing on the same phone.
