# Design

## Context

The catalog preserves whole-ride distance, elapsed time and maxima. Chart reductions and the visible map area cannot supply aligned samples.

## Goals / Non-Goals

Give an immediate overview and direct chart access without a storage migration, new native interfaces or full-history transfers.

## Decisions

- Request rideStats for the open snapshot on expansion. Stream a fixed projection in the shared SQLite reader under existing cancellation, boundary and row limits. Reuse energy counter rules. Compute average absolute speed with trapezoidal integration over consecutive riding samples.
- Use the existing segmented GPS track with a vertical deadband for estimated climbs and descents. Format all numbers in the frontend.
- Use the chart group identifiers for focus and scroll targets. Keep card expansion local and preserve the shared viewport.

## Risks / Trade-offs

Reduced history can miss peaks. Mark derived figures accordingly. Avoid repeat reads for identical snapshots, cancel obsolete requests and keep the rest of review available on failure.
