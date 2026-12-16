# Design

## Context

The shared service already obtains current Refloat values at connection and after writes. Session events have monotonic sequence numbers, commit boundaries and archive support.

## Goals / Non-Goals

Capture actual portable values without depending on a WebView or a saved Tune name. No extra device requests, restore action, inferred external change time or historical backfill.

## Decisions

- On a new current revision during recording, filter with the existing Tune policy and retain display metadata alongside canonical values. Deduplicate against the last durable observation so process restarts and reconnects work.
- Use bounded, sample-independent events in the existing SQLite schema. Validate stored payloads. Old baseline sessions have zero entries. No new dependencies or host ABI changes.
- Page snapshots through the shared loopback session reader. Review compares adjacent observations by field name, marks their times and links entries to the chart.

## Risks / Trade-offs

Snapshots duplicate some labels to make archived history independent of firmware and the Tune library. Limit each observation to 65,536 bytes and each ride to 128 observations. Three per page leave space for the response envelope below 256 KiB. A late first read or a change made elsewhere is dated only when observed.
