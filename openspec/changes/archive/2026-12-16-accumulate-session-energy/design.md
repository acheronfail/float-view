# Design

## Context

Session review already scans bounded pages of exact readings before reducing each line. Independent reduction followed by subtraction would lose net peaks.

## Goals / Non-Goals

Keep observed increases across resets, pages and filtered ranges. Preserve existing gap rules and session zero. Leave raw readings and exports unchanged.

## Decisions

Start both totals at the first complete valid row. Track each last valid value and total independently. A decrease starts a new segment at the accumulated total. Subsequent increases count from the new reading, even if it was nonzero. Break the affected line and net line so neither interpolates across the reset. Compute net from the updated totals before reduction.

Scan earlier samples even outside the displayed intervals. Bound reset indications by the chart resolution and share an indication when both counters reset together. This fits the current request model without extra reads or dependencies.

## Risks / Trade-offs

A reset can erase unobserved consumption. Describe the totals as recorded increases and mark resets. Treat any decrease as a reset, matching the existing detector. A restart that never produces a lower reading cannot be inferred from counters alone.
