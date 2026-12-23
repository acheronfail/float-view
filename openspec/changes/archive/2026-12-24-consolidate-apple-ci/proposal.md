# Proposal

## Why

Repeated hosted Mac allocation failures interrupt distribution. A master push and a release tag often compete for runners for the same source.

## What Changes

- Serialize Build apps runs and skip superseded or release-tagged nightlies.
- Share one frontend build across native packages and combine direct Apple packaging.
- Keep separate store signing jobs and share an upload runner with independent, recoverable deliveries.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-distribution` changes nightly selection and makes independent Apple retries explicit.

## Impact

Remove duplicated workflow jobs and frontend setup. Update release tooling, tests and operator guidance. No new dependencies, app API or persistence changes. Sharing native binaries, changing signing policy and publishing releases are out of scope.
