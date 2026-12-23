# Proposal

## Why

Opening cold settings currently transfers dozens of large packets even for an audited release. Unknown builds can also stall Live during connection.

## What Changes

- Replace compact layouts with complete deduplicated release XML and check the catalogue against every pinned tag.
- Defer uncached XML work to Tunes and settings. Resolve known releases with two small reads and show progress for full fallback downloads.
- Preserve existing write guards, full readback, BMS behavior and storage. No background transfer or additional request overlap.

## Capabilities

### Modified Capabilities

- `refloat-configuration` governs catalogue admission, audit and on-demand fallback.
- `backend-contract` exposes optional byte progress in configuration summaries.
- `live-board-dashboard` displays progress in both editors.

## Impact

Shared Rust, the Svelte client, simulator and conformance share the new behavior through existing host transports. No new host methods, dependencies or storage changes.
