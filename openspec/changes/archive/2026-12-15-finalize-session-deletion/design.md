## Context

The catalog already marks a session pending deletion before removing files. Existing queries, board totals and storage calculations exclude marked rows. A reader may release its lease after the deletion request returns.

## Goals / Non-Goals

Make confirmation final and reclaim the original file automatically. Keep active ride and exclusive maintenance protections. No undo period, new storage marker, host API or changes to exported files.

## Decisions

- Remove the public method while preserving its diagnostic vocabulary entry so saved events remain readable.
- Keep the durable pending flag as the only authority for cleanup. Logical deletion advances the visible catalog revision once.
- Mark any outstanding reader lease for notification under the lease lock. Final release signals the process worker, which checks the catalog under the existing owner lock. Readers never perform file deletion.
- Coalesce release notifications. Reuse keyset cleanup and startup recovery, avoiding repeated idle database scans and per-file background threads.

## Risks / Trade-offs

The board's session storage total can fall before the operating system releases file space. A slow reader may delay reclamation. A crash or cleanup failure leaves the catalog marker available for retry on restart.
