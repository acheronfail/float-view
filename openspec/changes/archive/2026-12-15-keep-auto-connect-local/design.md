# Design

## Context

The version 1 manifest carries an optional board history reference. Import currently maps it to a saved board even when the destination lacks a local Bluetooth association.

## Goals / Non-Goals

Keep auto-connect local without disrupting portable preferences or supported archives. Leave stored settings, live snapshots and Bluetooth behavior unchanged.

## Decisions

- Exclude both the local saved-device field and the history reference from the export representation. Keep the ordinary settings serializer intact.
- Validate legacy references against the manifest boards and discard them. Continue rejecting a non-null local identifier in a transfer. Both omitted fields are optional in version 1.
- Read the current selection inside the import transaction when applying preferences. Use the same rule in the mock. No preference update occurs when the user opts out.

## Risks / Trade-offs

New installations require an explicit local selection. Earlier installations may already have a selection from an old import. Its origin cannot be distinguished from a local choice, so this change leaves existing data intact.
