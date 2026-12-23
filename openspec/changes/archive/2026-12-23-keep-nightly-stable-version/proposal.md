# Proposal

## Why

Rolling nightlies currently claim the next patch before a release has been chosen. Keeping the stable version makes the starting point of each nightly visible.

## What Changes

- Remove the nightly patch increment and retain the commit count and hash.
- Leave stable and candidate releases, build numbers and existing tags alone.

## Capabilities

### Modified Capabilities

- `app-distribution` will use the greatest stable ancestor's version for nightly builds.

## Impact

CI generates the display version, package names and native marketing version from one resolver. No API, storage or dependency changes are needed.
