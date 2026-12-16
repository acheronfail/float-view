# Design

## Context

Version one shipped. Tag generation, nightlies and release notes still accept incomplete history in different ways.

## Goals / Non-Goals

Use one stable ancestry rule before confirmation or publication. Keep existing storage compatibility, CI build numbering, platform selection and store gates. Leave the completed cleanup manifest and verification records intact.

## Decisions

- Select the greatest numeric stable tag reachable from the requested commit. Tagged builds require a lower version, so the target cannot validate itself.
- A missing base stops the operation and explains how to recover the checkout. Guessing a version could reserve an unintended tag.
- Candidate and nightly notes may advance from an intervening RC only after establishing stable history. Publishing a prepared nightly retains its identity if another tag arrives during the build.

## Risks / Trade-offs

A checkout without the required tags, including an attempt to rebuild the earliest stable release without a predecessor, fails explicitly. Verify with temporary Git histories and a simulated publication service.
