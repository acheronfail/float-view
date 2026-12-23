# Proposal

## Why

An uncached Refloat 1.2.1 connection needs 65 schema requests before auxiliary discovery can progress. A single current-values read can provide the observations needed by Live on all audited layouts.

## What Changes

- Generate a bounded read-only catalog covering all 23 layouts in the tagged release corpus. Replace eager XML transfers on recognized cold starts with a checked values read.
- Preserve battery warnings, Remote Tilt checks and saved Tune history. Load the actual schema on demand for Tunes and Refloat settings.
- Keep cache validation, unknown layout fallback, mode and write safeguards. No new radio concurrency, support grants, custom build profiles or storage changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `refloat-configuration` — distinguish Live observations from full configuration admission.
- `backend-contract` — expose deferred availability and make opening configuration load the schema.
- `live-board-dashboard` — keep editor and Tune entry points accessible before schema admission.

## Impact

Shared Rust configuration, service and loopback layers, frontend contract and consumers, conformance and offline release audit. All hosts use the shared API. No OS adapter changes.
