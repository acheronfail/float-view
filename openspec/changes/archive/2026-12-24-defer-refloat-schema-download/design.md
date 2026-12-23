# Design

## Context

Command 93 includes a signature and a complete current value set. Signature inputs omit numeric scales and editor constraints. The 60 source tags share 23 decoding layouts, including ambiguous legacy INFO versions.

## Goals / Non-Goals

Keep Live operational without fetching XML on known layouts. Preserve all previously supported layouts, cached identities and verification rules. Do not infer write permission or an exact patch version from a signature.

## Decisions

- Generate compact read-only XML layouts from the pinned corpus. Reuse the bounded production XML and value codecs. Some legacy releases contain wire types outside the persisted editor record format. Audit version and signature pairs, wire order, scaling, and history metadata across tags. Keep help text out of the catalog.
- Prefer validated cached schemas. On a miss, try one mode-eligible values read for a catalogued INFO version. Validate the whole reply against the matching layout. Use the existing schema path if recognition fails.
- Distinguish deferred observations from admitted schema identity. Only Live consumers can use the former. Opening either editor requests full schema admission and fresh current values when allowed, under the same generation and service deadline as other board operations. Retain normal reconnect, flywheel and limited mode restrictions.

## Risks / Trade-offs

An unofficial build could mimic the metadata of an official release. Restrict the optimization to listed pairs and keep editor authority separate. The first editor open may incur the full transfer. Verify this path and measure actual BLE traffic with identical disposable stores and fixture routes.
