# Design

## Context

The shared header already owns a modal overlay with Board-specific layout. Review already loads bounded marker pages independently of samples.

## Goals / Non-Goals

Keep one focus and activation implementation. Preserve the Board layout and existing session commands. Avoid new settings or queries.

## Decisions

- Use the shared overlay's cards and controls with grouped session actions. Keep disabled actions and their common explanation together.
- Derive visible markers in the session view for the map, plots and timeline. Scope the switch like Show ride time so live refresh preserves it without storage changes.
- Cycle through overlapping markers at their existing targets to retain access without a permanent picker.

## Risks / Trade-offs

Test small screens, cancellation and focus when handing off to confirmations. Hiding the only marker locations should release map space without implying that recordings were deleted.
