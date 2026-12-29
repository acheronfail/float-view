# Design

## Context

Generated JPEGs already have fixed device folders and numbered names. Apple associates images with version localizations. Google requires a temporary edit even for image reads.

## Goals / Non-Goals

Support scoped local updates and a default preview. Exclude version creation, automatic release jobs and app changes.

## Decisions

Reuse Python delivery authentication and bounded transports. Inspect JPEGs locally before accessing stores. Resolve Apple placement groups from reference data and reuse images by content identity. Stage replacements before removing obsolete placements where capacity permits. Compare Play hashes in order and validate edits before commit. Use separate local store permissions.

## Risks / Trade-offs

Apple placement changes and different stores are not atomic. Preserve library images, stop on uncertainty and preview again. Serialize Play edits with console work. Google may review committed listing edits.
