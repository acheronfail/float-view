# Design

## Context

CI derives the commit count from the stable tag but currently increments the patch before forming the nightly version.

## Goals / Non-Goals

Keep the base consistent across the tag, asset names and marketing version. Preserve release commands and publication rules.

## Decisions

Append the existing suffix directly to the stable tag in the shared resolver. Rewriting just the GitHub tag at publication would leave package names and embedded versions inconsistent.

## Risks / Trade-offs

SemVer ranks a nightly below its stable base. The independent CI build number continues to identify successive builds. Existing nightlies remain subject to normal cleanup after successful publication.
