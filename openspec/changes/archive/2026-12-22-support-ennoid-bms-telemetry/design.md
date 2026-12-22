# Design

## Context

A discovery trace matches the XLITE-24-V4 6.05 firmware identity through a motor controller. The trace contains no BMS values request. The manufacturer publishes images for the [original XLITE](https://www.ennoid.me/bms/xlite), [V2](https://www.ennoid.me/bms/xlite-v2), [V3](https://www.ennoid.me/bms/xlite-v3), [V4](https://www.ennoid.me/bms/xlite-v4) and [Master](https://www.ennoid.me/bms/master-xlite). The V4 release notes place basic health reporting in 6.02 and status messages in 6.06.

## Goals / Non-Goals

Use the same telemetry service, safety bounds, freshness and failure handling for direct and forwarded reads. Enable the existing configuration editor over direct connections. Exclude separate control commands, speculative firmware matches and changes to persistence.

## Decisions

- Match type, hardware name, release, test marker and slot count once per selection. Keep the profile with the generation. Length alone is ambiguous because the last two bytes of 6.02 occupy the stock pressure position and 6.05 can resemble an empty extended status.
- ENNOID 6.00 ends after the lifetime counters and reports an IC temperature but a fixed zero in the health slot. Omit this unavailable reading from history. The published 20- and 24-cell V2 images have identical digests and identify as 24-V2. Trust the bounded packet cell count.
- Consume the two opaque state bytes on 6.02 and 6.05 without deriving charging or fault claims. Require the extended ending for 6.06. Map the exact 6.06 Charging label to the existing charging signal. Use generic probes, skip constant sensor placeholders and keep the reported humidity sensor separate.
- Mark the ENNOID sensor layout independently from settings availability. Require exact direct firmware admission and match the live slot-zero fingerprint and wire signature to the release. Reuse the existing serialized scheduler, complete write with explicit review and readback. Respect device write refusal without unlock attempts or automatic retries. Both hosts serve the same Rust projection. No BLE name heuristics or host-specific protocol logic.

## Risks / Trade-offs

Exercised firmware identity, values and configuration handlers with synthetic inputs and in-memory storage. Flash persistence and peripheral updates remain unverified. All inspected defaults specify 24 cells, even on other variants. Some 6.00 releases report a different probe count after a write. Always compare readback. Matching results across release images prove packet shape for those inputs. The rider confirmed operation on their setup. See [verification limits](tasks.md#rider-confirmation-and-verification-limits) for the scope of that report. Restrict decoding to the established 50-cell and 50-temperature bounds even on larger master systems.
