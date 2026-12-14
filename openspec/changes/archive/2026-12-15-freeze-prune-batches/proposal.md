## Why

A maximum random session UUID cannot freeze eligibility. A ride finished after preview can lose samples without being included in the user's estimate. Restart also continues irreversible work without asking.

## What Changes

- Freeze completed ride membership at preview and exclude active, paused, later imported and newly completed rides. Keep historical maintenance available during recording and pauses.
- **BREAKING** Require the completed preview identity for all-ride confirmation. Offer explicit resume or stop on restart.
- Replace live UUID-range selection with durable membership. Preserve completed work and all supported recordings. Leave single-ride workflow, pruning algorithm, re-prune policy and post-commit cancellation accounting outside this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-contract` defines preview authority and recovery choices.
- `platform-hosts` requires the same restart decision on all platforms.
- `backend-conformance` covers preview isolation and interrupted work.
- `public-data-compatibility` covers the supported catalog transition.

## Impact

The shared product store, backend service, authenticated server, TypeScript contract, mock, shared UI and tests change together. Marker 103 adds catalog membership without changing session or archive schemas. Both native adapters reuse existing bindings. No new dependencies.
