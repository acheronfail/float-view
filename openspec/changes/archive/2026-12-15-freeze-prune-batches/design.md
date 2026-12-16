## Context

The single maintenance owner currently walks a live UUID range. Completion and UUID order are independent.

## Goals / Non-Goals

Keep memory bounded and existing session leases and archive formats intact. Leave single-session recovery and selection rules unchanged.

## Decisions

- Atomically materialize the completed catalog IDs and history revisions in a singleton SQLite membership table at preview. Cascade deletes so reimport cannot revive a member. Keyset through this table on disk. A timestamp cutoff cannot exclude later imports of older rides.
- Use the existing preview operation ID as a one-use confirmation token, with a new execution identity. Reject stale estimates. Keep only one plan and no new native operations.
- Hold recovered confirmed batches before the first worker tick until a correlated resume or cancellation. Reconcile a committed in-flight member before advancing. Abandon unfinished previews. Use the existing shared progress surface for the decision.

## Risks / Trade-offs

- Snapshot storage scales with catalog size. Bound admission by the owned catalog limit and keep member lists outside public messages.
- Interrupted catalog publication requires validation before retry. Old clients reject the newer marker. No destructive downgrade.

## Migration Plan

Validate exact supported schemas, install the new table and retire unsafe old batches in one transaction, validate again and publish 103 atomically. Accept already committed upgrades during restart.
