# Design

## Context

The route shares one timeline and two read slots. A single viewport change can request more than a megabyte of decoded series, most outside the visible area.

## Goals / Non-Goals

Target a useful chart within 300 ms of opening the reference ride and settled updates within 50 ms of navigation. Time new and repeated ranges separately. Keep exact bucket extrema, continuity, interaction and data compatibility. No backend contract or recording changes.

## Decisions

Use smaller complete chart groups and prioritize those in view before prefetch. Keep the last painted result until refinement. Share pending reads between the initial load and the scroll observer. Prefer the chart under the gesture even when an observer notification is pending. Restore the retained overview on reset while the plot key still matches. Delay route setup until the first chart paints, with an independent deadline for slow or empty charts. Live and map-driven review can start the track immediately.

Optimize SQLite projection and reuse exact observations for overlapping ranges when file state, snapshot and fields match. Keep the existing reducer for every resolution and gap policy. Retain only bounded data per validated source, with no open database handles. Fall back to streaming when limits are reached.

Keep successful startup integrity checks with the store. Readers verify the schema, catalog and snapshot and can reuse the expensive checks only when both database and WAL identities and modification stamps are unchanged. Missing or unsupported file metadata forces full validation. Keep observations for one recording at a time.

## Risks / Trade-offs

Smaller groups can increase request counts when scrolling. Check scroll, map, cache invalidation and cancellation alongside timing on the same phone. Keep admission limits and protect active sessions from stale results.
