# Proposal

## Why

The initial launch and one-time tag cleanup are complete. Missing history can still produce fabricated versions and release notes that start at the first commit.

## What Changes

- Retire the completed launch requirements and remove the special first-release numbering rules.
- **BREAKING** Release tooling will stop with recovery guidance when the selected history lacks a stable base tag.
- Retain normal candidate promotion, semantic bumps, nightly ordering and protected publication.

## Capabilities

### Modified Capabilities

- `app-distribution` requires a reachable stable base for release operations.

## Impact

Changes affect repository scripts, their tests and release documentation. No tags, published assets, archived evidence, app APIs, stored data or dependencies change.
