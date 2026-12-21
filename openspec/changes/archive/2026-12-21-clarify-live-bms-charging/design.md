# Design

## Context

Controller voltage can be higher than the sum of reported cells. The existing controller visual warning, voice policy and firmware faults serve separate purposes.

## Goals / Non-Goals

Give automatic, sourced battery readings and preserve every safety channel. Leave the estimator, raw telemetry, storage, settings, hardware and speech unchanged.

## Decisions

- Keep the visual controller gate intact. Project a separate nullable one-based cell number from Rust using the validated profile and a fresh route-matched observation. This avoids weakening controller warnings or embedding chemistry in a client. Both hosts use the shared server and require no new binding.
- Reuse the fresh BMS snapshot for presentation. Check cell count, positivity and pack agreement before substituting voltage. Retain independent high-cell evidence even if the pack total disagrees. Keep raw fields accessible.
- Count distinct fresh BMS charge transitions in the live page before the existing activity hold. Keep only the last two restarts and clear on expiry or context changes. No new poller or dependency.

## Risks / Trade-offs

Status toggles can miss faster switching or include manual interruptions. Describe observed interruptions without diagnosing the charger. A profile reference is independent of BMS configuration. Stale data and unknown profiles cannot justify an inferred cell warning.
