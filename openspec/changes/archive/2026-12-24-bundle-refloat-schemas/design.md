# Design

## Context

A 23-layout Live decoder covers 60 tags with 38 distinct settings XMLs. The wire signature omits some constraints. An ESP32 byte bridge with host-built firmware handlers selected all 38 using two command-92 probes across five firmware revisions and two generator versions.

## Goals / Non-Goals

Remove redundant transfers for known releases and keep unknown builds usable. Preserve connection-scoped state, no automatic XML transfer and no change to BMS, concurrency, storage or permission policy.

## Decisions

- Generate one compressed catalogue from audited release sources. Share it with Live through the existing version/signature filter. Test against the independent release corpus in Rust and compare local upstream tags when running the source audit.
- On a cache miss defer open. If Live has a complete observation, check two four-byte replies for index zero at offset zero and total minus four. Require the reported version, wire signature, compressed and expanded sizes and zlib trailer to identify exactly one entry. Verify the selected bundled XML fingerprint locally. Use the existing admission path and fresh read. Keep inferred matches out of the downloaded cache.
- For unknown versions, absent evidence or a valid mismatch start normal bounded paging on demand. Reject invalid envelopes, stale routes, offsets or totals. Distinguish probes from sequential reads. Report progress from accepted sequential bytes only, through shared state to both surfaces. Release state on failure or disconnect.

## Risks / Trade-offs

Lengths and Adler-32 discriminate known builds without authenticating arbitrary changes. This accepted trade-off is limited to unambiguous catalogue hits. Different compression can cause a conservative miss. Keep the full fallback, normal checks and verified readback. The catalogue adds roughly 774 KiB before packaging.
