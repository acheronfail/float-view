# Design

## Context

Historical plots share a viewport, map selection and recording time mapping. Native scrolling can take ownership before pointer release.

## Goals / Non-Goals

Preserve single-finger inspection, vertical scrolling, mouse and keyboard behavior. Leave storage, service dispatch and filtering policy alone.

## Decisions

- Defer touch selection until release or horizontal intent. Track two contacts on one plot, mapping the starting time anchor to the moving midpoint. Commit the preview once. Ignore residual contacts.
- Keep a compact full-ride overview while zoomed. Use the existing bounded series and compact timeline. Keep navigation usable without speed data. Reuse the chart viewport for preview and settlement.
- Send a single optional UI selection signal to mobile WebViews. Hosts choose system feedback. No telemetry crosses this boundary.

## Risks / Trade-offs

Keep handles usable at narrow spans, ignore cancelled or stale drags and suppress navigation during map filtering. Test simulated gestures in both browser engines. Native feedback needs host verification.
