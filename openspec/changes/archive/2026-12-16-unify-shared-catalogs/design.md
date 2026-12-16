## Context

The service owns product choices. The hand-written contract exposes them to the UI and mock. The simulator supplies independent protocol evidence.

## Goals / Non-Goals

Make an addition to a catalog reach all consumers without parallel inventories. Preserve stored identities, baseline fixtures, protocol families, public shapes and curve semantics. Leave UI-only formatting and OS policy with their owners.

## Decisions

Use checked-in data shared by Rust and TypeScript where both consume product metadata. Derive types from keys. Keep the session field mapping and firmware codes typed in Rust. Keep a separate simulator mapping and independent pinned numerical and byte examples. No runtime file access on devices, general generator or new third-party dependencies.

## Risks / Trade-offs

Shared inputs can hide mistakes. Test concrete outcomes, unknown values and bounds independently. Avoid relying on insertion order for persisted IDs and codes. Verify clean type checks, bundling and direct service snapshots.

Android incremental tasks and CI cache keys must track product-store JSON so a data-only change rebuilds the embedded catalogs.
