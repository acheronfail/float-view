# Design

## Context

Normal slots share one catalog with Rust and one hold gesture for configuration.

## Goals / Non-Goals

Offer the existing Tune action without changing default slots or adding reads.

## Decisions

Pass the existing Live label and opener to all five boxes. Keep previews local and map the slot to the same action when seeding a custom layout.

## Risks / Trade-offs

Unavailable Tunes must leave the slot configurable. Truncate long names visually while retaining their accessible text.
