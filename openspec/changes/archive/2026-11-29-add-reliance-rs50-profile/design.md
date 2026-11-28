# Design

## Context

The shared voltage estimator already supports cell profiles with a single low-load curve. The Advanced picker reads the service catalog.

## Goals / Non-Goals

Add a selectable RS50 curve for custom packs. Keep pack preset defaults and saved profile records as stored.

## Decisions

Digitize the measured C/30 trace at 25 °C in About:Energy's Figure 2.1. Take interior knots at 10% steps along the trace's 5.27 Ah discharge axis and round to 0.01 V. Anchor the curve at 4.2 V and 2.5 V using the cell specification. Record provenance with the pinned fixture and publish a new catalog version.

## Risks / Trade-offs

C/30 approximates a rested cell. Initial readings under load can reflect voltage sag because the profile has a single curve. The existing display-empty reserve and temporal estimation rules apply.
