## Context

The controller may supply a complete inventory during discovery. Otherwise automatic BMS selection starts by enumerating CAN. The shared store validates the exact catalog schema.

## Goals / Non-Goals

Avoid repeat scans for a verified saved route. Preserve public settings, guest behavior, firmware admission and scheduler policy. No new host APIs or dependencies.

## Decisions

- Load BMS routing at activation using the resolved board identity. A transport association alone may refer to another controller.
- Keep a separate private row keyed by saved board with cascading deletion. A profile field would affect revisions, exports and manual selection.
- Reuse the controller hint's ID and UUID validation. Prioritize direct and explicit routes, then a complete current inventory. Probe a learned route only when enumeration would otherwise be needed. Require a valid first observation before learning, and keep later polling failures on the existing retry policy.
- Clear stale hints and consume the fallback once. A fresh inventory retains existing ambiguity and unsupported-device rules.

## Risks / Trade-offs

- A newly added second BMS may remain unseen on a successful shortcut. A complete inventory always wins and explicit selection remains available.
- A stale address costs one failed request before automatic discovery. Existing timeouts bound that cost.

## Migration Plan

Validate supported catalog shapes and add the hint table transactionally before publishing marker 105. Recognize committed upgrades on restart, including an unpublished 104 upgrade. Older builds will refuse the newer marker. Recovery requires a compatible build.
