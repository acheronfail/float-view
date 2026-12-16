# Design

## Context

Series reduction has access to session metadata and ordered ride phases. The energy calculation consumes exact rows across pages and settings changes can reuse those rows.

## Goals / Non-Goals

Keep elapsed-time continuity consistent across charts without moving energy reduction into the backend. Keep recording boundaries, missing values and map exclusions independent.

## Decisions

Return a parallel `automaticGapAfter` boolean array on exact sample pages. Use the reader's existing lookahead to compare the last returned row to the first row of the next page. Share the kernel's threshold calculation with series. This avoids cursor changes, extra sample reads and exposing phase or deriving historical cadence from current settings. Retain the preceding flag across pages. Explicit thresholds use the actual elapsed delta instead.

Use the same pairwise decision for mock sample pages and mock series, capturing cadence at session creation and applying retained resolution. Both native hosts pass the same JSON through the shared service.

## Risks / Trade-offs

The extra column has one boolean per bounded sample. Validate length and type, test continuation and final rows, and ship the client with its matching service. No stored data changes.
