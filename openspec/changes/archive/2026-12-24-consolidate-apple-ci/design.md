# Design

## Context

Build apps owns one run counter and independent GitHub, Play and Apple delivery paths. Separate signing and upload environments restrict credentials to tags.

## Goals / Non-Goals

Reduce Mac allocations while retaining per-platform selection, artifact provenance, checks and receipts. Leave local compilation, signed archive formation and Apple review unchanged.

## Decisions

- Queue whole workflows with multiple pending slots. Canceling by commit could interrupt a tag or publication. Refresh master and tags after Linux checks and check the publication checkout again. A late tag may wait behind an active build.
- Produce one versioned HTML artifact in preparation. Pin consumers to its run, attempt and digest. Reuse the existing native packaging commands and keep local frontend generation.
- Share Xcode 27 for direct downloads, keeping both architectures and separate caches. Retain parallel protected signing and run both delivery processes concurrently on one protected Mac. Preserve independent failures, prior receipt checks and manual selection.
- Require positive evidence from earlier job attempts for a first transport on rerun. An absent receipt alone cannot prove safety. Retain same-run binary checks and fail closed on uncertainty.

## Risks / Trade-offs

Serialization can delay unrelated releases. Skip stale master commits and avoid unnecessary rebuilds. A shared upload runner can fail before both deliveries, so retain platform-specific recovery and separate receipts. Hosted toolchain and Apple service behavior require observation on a future authorized run.

## Migration Plan

Keep the workflow path and counter. Existing tags retain their original workflows. Revert the workflow and tooling together on a new revision if needed.
