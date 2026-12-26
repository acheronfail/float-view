# Design

## Context

The Rust slot validator and frontend share JSON. Normal slots store field keys. Custom widgets additionally store size and presentation.

## Goals / Non-Goals

Register compatible widgets once and share rendering, activation and discovery. Retain the five slots and both layout editors. Exclude extra actions, visuals, ranges and charts from normal selection.

## Decisions

Derive selectable entries from readings, controls and actions with explicit custom exclusions. Use the same picker with grouped results and shared filtering while keeping modal placement and save behavior local. Reuse LiveNumber and consolidate compact action handling. Keep normal hold configuration separate from custom hold and drag.

## Risks / Trade-offs

Check persisted identifiers, disconnected preview isolation, pointer cancellation, keyboard focus and rejection paths. No migration is needed.
