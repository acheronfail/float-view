# Proposal

## Why

The diagnostic timeline for a failed CAN connection shows a firmware probe reply and a verification timeout. The export omits the discovery bytes needed to identify the queried CAN ID, compare the replies, and check the fallback inventory.

## What Changes

- Preserve the decoded VESC payload bytes for controller and auxiliary discovery, including outgoing CAN forwarding headers and recognized replies rejected during discovery.
- Explain in Settings and in the export that discovery payloads can include hardware identifiers and firmware text.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `support-diagnostics` retains bounded, unredacted discovery packets in local diagnostic reports.

## Impact

Shared Rust diagnostic capture and Settings copy on both native platforms. Existing diagnostic bounds, report containers, and storage format apply. Discovery timeouts, retries, and controller admission are outside this change.
