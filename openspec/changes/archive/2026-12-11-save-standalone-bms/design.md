# Design

## Context

The connection coordinator recognizes exact direct BMS identities before controller activation. The service currently saves board identity only during controller activation.

## Goals / Non-Goals

Save the BMS name and Bluetooth association across app restarts. Reuse the existing revisioned name operation. Do not add board setup, a ride owner, or new BMS commands.

## Decisions

- Emit the verified private BMS identity to the shared service before publishing BMS readiness. Only saved intent writes a catalog entry, and a failed write does not report a successful saved connection.
- Reuse the bounded device catalog and archive shapes with a distinct opaque BMS identity namespace. Use a meaningful firmware UUID for stable identity and otherwise reuse only an exact local association, allocating a random logical ID for a new association. Do not expose hardware UUIDs or add storage columns.
- Expose an additive BMS discriminator on saved entries. The Connect tab uses it for the badge and icon, while ride-oriented lists only show boards. The BMS view uses the existing name operation. Clearing a custom name returns to the advertised name.

## Risks / Trade-offs

Only exact firmware classification decides that a nearby device is a BMS on first connection. The generic first-time prompt remains because advertisements alone are not sufficient. A BMS without a meaningful firmware ID cannot be matched automatically on another platform.
