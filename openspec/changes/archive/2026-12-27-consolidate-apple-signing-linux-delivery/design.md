# Design

## Context

The release counter, direct downloads and protected credentials stay in Build apps.
Existing retries identify separate signing jobs and compare the original binary digest.

## Goals / Non-Goals

Reduce Mac allocations while retaining per-platform selection and recovery. Keep
distinct direct and store builds and existing distribution identities.

## Decisions

- Run store steps sequentially on Xcode 27 with shared setup and separate temporary
  keychains. Retain each verified output immediately. Use independent Linux upload
  jobs so a partial signing failure cannot misrepresent a peer's upload history.
- Bind downloads to signing outputs and verify package hashes and CI records.
  Reuse retained artifacts on reruns to avoid changing already delivered binaries.
- Use Apple's Build Upload API with Node's built-in ES256 support and Python's
  HTTP client. This removes altool and the last Mac allocation while keeping the
  same tag-only upload environment. Never forward API credentials to file URLs.
- Preserve preflight, per-platform receipts and fail-closed handling of uncertain
  submissions. Keep the workflow path and the native counter unchanged.

## Risks / Trade-offs

Sequential signing lengthens uncongested runs. Preserve separate failure signals
and test interrupted transports, missing jobs, altered records and partial success.
Live acceptance requires observing a tagged run.

## Migration Plan

Existing tags keep their workflow. Deploy both stages together. Correct defects on
a new revision without moving tags or resending ambiguous submissions.
