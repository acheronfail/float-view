## Context

The service deadline includes queue time. The scheduler starts a separate timer on transmission. Resolving the service waiter alone leaves a queued command eligible. Failure replies can also beat the snapshot clearing a pending write.

## Goals / Non-Goals

Keep expired Refloat writes off the wire and reconcile uncertain Tune outcomes without retrying mutations. Preserve time budgets, BLE flow control, routing and schema download behavior.

## Decisions

- On service expiry withdraw only an undispatched configuration write for that connection. Use normal cancellation completion to release the configuration operation and mutation lease. Keep any dispatched write and verification in flight. Board operations are admitted one at a time.
- Reuse the bounded review settlement mechanism for the pending write. Recheck identity, visibility, readiness and competing work before exactly one automatic read. On timeout leave manual recovery available.

## Risks / Trade-offs

A delayed reply can still follow an actual transmission. A fresh read remains authoritative. Verify cancellation at the deadline, both response orders, blocked recovery, disconnects and restoration on a BLE fixture.
