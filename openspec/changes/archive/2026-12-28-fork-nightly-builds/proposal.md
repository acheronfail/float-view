# Proposal

## Why

A default-branch fork can lack both stable tags and distribution credentials. Contributors need downloadable development builds.

## What Changes

Allow fork master builds to derive a nightly from untagged history and retain development packages in Actions.

## Capabilities

### New Capabilities

### Modified Capabilities

- `app-distribution` gains fork development builds.

## Impact

Change CI preparation and direct packaging only. Preserve tagged releases and upstream safeguards. No API, storage, dependency or compatibility changes or obsolete paths to remove.
