# Design

## Context

Rolling events expire quickly and a retained incident can outlive its process.

## Goals / Non-Goals

Explain compatibility in one immutable export. Preserve product state, existing client limits and write decisions.

## Decisions

- Keep validated observations with connection state and compact incident metadata. Use optional version-2 extensions so historical records remain readable.
- Compare saved identities with the store's canonical Tune logic. Bound metadata separately from event capacity and keep product read failure independent of export.
- Freeze a zero-wait read-only catalog transaction at preparation and read the bounded page on the existing report worker. A failed reader leaves independent incident export available.
- Use the existing configuration codec at build time to derive field shapes from the audited fixtures. This avoids shipping XML, runtime decompression and a second manually maintained field catalog.
- Separate source windows and rebase correlation by process. Put structured detail in the manifest to preserve preview bounds.
- Report unavailable selections through strict shared dispatch, allowing lookup without accepting arbitrary frontend text.

## Risks / Trade-offs

Report identity disclosure is deliberate. Restrict it to scoped product fields and update public sharing guidance. Limit reference work and report uncertain matches explicitly. Never use diagnostic comparisons to grant authority.
