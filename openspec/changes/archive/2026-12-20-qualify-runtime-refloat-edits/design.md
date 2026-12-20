# Design

## Context

Schema admission serves cache hits and fresh downloads. The service owns current revisions and the coordinator owns live safety. Both editor writes and Tune apply use the same command and lease.

## Goals / Non-Goals

Prove byte fidelity for ordinary edits without granting other mutations or treating a valid payload as evidence of firmware semantics. Keep audited minor matching, legacy resolution, supported Tune families, storage and host boundaries intact.

## Decisions

- Classify the schema separately from the verified protocol or limited safety version. Retain known matching profiles and reject known foreign families. For unfamiliar schemas require the strict encoder to reproduce the complete decoded command-93 payload, including signature. Reject runtime string layouts because the codec lacks firmware-specific string bounds.
- Associate the result with the service's current revision, replacing it on every current read and readback. Defaults, cache and stale responses cannot supply it. Reuse the strict encoder for the full draft. A mismatch leaves valid reads available. Keep revision numbers increasing across connection resets so stale drafts cannot match a new first read.
- Check editor versus Tune authority at admission and dispatch. Retain the existing Tune eligibility boundary, including limited idle applies for the recognized signature. The shared summary adds a Tune capability so the UI can distinguish an editor-only connection without a release list. Reuse the existing write-block reason for failed verification.
- Test with a bounded transformation of the stock fixture, independently checking the exact command bytes. No new protocol, physical transport or firmware family is introduced.

## Risks / Trade-offs

Equal bytes cannot establish the meaning of settings. Keep all independent status checks, fresh telemetry and complete readback. Fail closed on unsupported encodings, validation errors, stale work or lost readiness. The additive summary field ships with the paired frontend and shared service.
