# Design

## Context

The startup observation path decodes current settings without configuration XML. Editor reads require admitted identity.

## Goals / Non-Goals

Request only current settings on Refresh. Preserve existing admission and review for writes.

## Decisions

Use a separate refresh operation with the existing single request deadline, generation checks and configuration scheduler. Reuse the startup decoder while deferred and the already admitted decoder otherwise. Return only confirmation and repeat the observed Tune lookup.

## Risks / Trade-offs

A failed or unsupported observation must leave no stale match or schema fallback. Keep explicit configuration access available separately.
