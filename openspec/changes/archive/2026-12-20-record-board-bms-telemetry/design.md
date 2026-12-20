# Design

## Context

The BMS service already decodes complete, route-checked command 96 observations independently of Refloat. The runtime caches a second copy for two temperature columns. Discovery may retain stale observations for display. Session readers and exports already understand optional numeric extensions.

## Goals / Non-Goals

Record independent electrical and balancing evidence wherever saved controller samples are committed, including idle. Preserve the controller timeline, diagnostic privacy, old logs and read-only BMS polling. No standalone recordings or faster radio sampling.

## Decisions

- Read the selected observation from the existing service through the coordinator, removing the runtime cache. Require attached matching route and no outstanding failed poll. Use the existing five-second age limit and exclude future observations.
- Store the latest qualifying observation once on the next committed controller sample. Keep its age and the two existing temperatures while fresh. In series, age without a BMS pack voltage marks a normal interval between polls. Missing age breaks continuity, as do existing time gaps and recording boundaries. Exact rows retain nulls for measurements that were not taken. A separate writer or a sample per poll would alter ride sequencing, counts and archive compatibility.
- Allow up to 20 BMS scalar fields and 50 individual cell readings beyond firmware and existing product extensions. Capture signed currents, voltages, BMS session and lifetime Ah and Wh counters, SoC, SoH, age, cell extrema and spread, individual cell voltages and balancing count and bit mask. Store recognised charging and charge fault indications separately from controller state. Never copy arbitrary status text or device identifiers.
- Reuse field discovery, history queries, CSV extension JSON and portable SQLite. Keep negotiated firmware limits unchanged. Use small chart groups for cells and keep raw diagnostic metadata available through sample queries.

## Risks / Trade-offs

Recording each reading once limits storage growth within the existing per-row byte limit. A newer poll can supersede an earlier one between saved samples. Normal ride pruning can remove rows containing measurements. Neither the live polling interval nor controller persistence guarantees capture of subsecond switching. BMS session counters can span multiple rides and never feed controller totals.
