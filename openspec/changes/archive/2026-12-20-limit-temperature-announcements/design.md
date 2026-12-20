# Design

## Context

The shared service combines qualifying ride phrases and gives voltage warnings priority.

## Goals / Non-Goals

Space temperature phrases independently within the existing speech slot. Keep the supported interval range and all host interfaces unchanged.

## Decisions

Use normalized ride state so that idle and unknown states cannot qualify and a rider balancing at zero speed can hear warnings. Track the last temperature announcement with a single process-local monotonic timestamp. Apply the longer interval only to temperature eligibility. Extending the shared cooldown would silence faster alerts, and per-source timestamps would allow consecutive warnings when the hottest component changes.

## Risks / Trade-offs

The shared speech slot can delay a repeat beyond the minimum. Evaluate fresh readings at the next eligible attempt without queuing a phrase.
