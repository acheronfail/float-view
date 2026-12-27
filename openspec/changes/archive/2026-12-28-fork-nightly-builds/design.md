# Design

## Context

Forks may lack tags and signing keys. The shared workflow also publishes releases.

## Goals / Non-Goals

Keep direct builds available without adding dependencies, changing storage or relaxing release checks.

## Decisions

Use GitHub fork metadata and master ref to select development packaging. Only absence of a stable base allows counting all reachable commits. Keep Git errors fatal. Bypass release lookup and publication. Verify Gradle debug signing and ad hoc Mac signing locally in CI. Reuse unsigned iOS packaging.

## Risks / Trade-offs

Ephemeral Android keys complicate upgrades. Mac packages lack notarization. Keep artifacts limited to the existing retention window.
