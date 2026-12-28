# Design

## Context

Rust already selects automatic attempts and tracks battery hysteresis separately from the live banner.

## Goals / Non-Goals

Keep triggers consistent across hosts. Keep ride recording independent of alerts. Only offer speech previews when speech is enabled.

## Decisions

Use additive stored booleans with strict complete writes. Format bounded messages in Rust at announcement cadence. Reserve independent updates for battery voltage and temperature so cleanup survives queue pressure. Each warning has its own stable native identifier. Keep existing sound defaults and avoid promising silence in Settings.

Rust keeps the last 100 automatic announcements in memory for the current ride. Saved rides follow the session identity across reconnects, guests follow the logical connection. Store typed alert parts and a timestamp to render icons, group matching adjacent entries and preserve every original reading. Publish only the latest ID and read the list on demand to keep frequent snapshots small. Share the read while Board actions or Alert log is open. Derive preview age and retained count locally. Both hosts use the shared server. Reuse permission observations and recovery. Remove Android’s automatic first-ride prompt while preserving manual permission requests and foreground logging.

## Risks / Trade-offs

The OS controls delivery and dismissal. Clear lingering warnings on startup and shutdown. Verify permission prompts and background replacement on devices.
