## MODIFIED Requirements

### Requirement: Stable versions follow explicit tags

Stable builds SHALL use strict `vX.Y.Z` tags on master history as their version source. The release helper SHALL derive patch, minor or major increments from the greatest stable ancestor tag, reset lower components and push an annotated tag only from a clean, current master checkout. Release operations SHALL stop with recovery guidance if no stable base is available. Published stable tags and assets SHALL be preserved.

#### Scenario: Explicit semantic increments

- **WHEN** the latest stable ancestor is `v1.2.3`
- **THEN** patch, minor and major release requests produce `v1.2.4`, `v1.3.0` and `v2.0.0` respectively

#### Scenario: Invalid or unsafe release request

- **WHEN** a tag is malformed, outside master history, already reserved, or the helper checkout is dirty or behind origin/master
- **THEN** release creation fails before publishing or replacing a stable release

#### Scenario: Missing stable history

- **WHEN** release preview, tag creation, distribution build preparation or publication cannot find a reachable stable `vX.Y.Z` tag, strictly earlier in version for a tagged build
- **THEN** the operation stops before confirmation, tag creation, packaging or publication and instructs the operator to fetch complete history and tags
- **AND** candidate, nightly and unrelated tags cannot substitute for a stable base

### Requirement: Nightlies follow the latest stable ancestor

Build apps runs SHALL serialize. Master pushes and manual master runs SHALL skip superseded commits and commits carrying a stable or numbered candidate tag. Other upstream nightlies SHALL use the exact greatest stable ancestor version and count commits since it, publish a commit-identified rolling prerelease without changing Latest, skip unchanged successful builds and remain retryable after failure. Master/nightly runs SHALL NOT select store jobs.

#### Scenario: Development after a minor release

- **WHEN** three commits follow `v1.2.0`
- **THEN** the build uses `v1.2.0-nightly.3.g<source-hash>` without creating a stable tag

#### Scenario: Unchanged source or failed build

- **WHEN** the current commit already has a successfully published Nightly, or a platform build fails
- **THEN** ordinary unchanged builds are skipped, and failures do not replace the last successful Nightly

#### Scenario: Release follows a master push

- **WHEN** master has advanced or the commit has a stable or numbered candidate tag when preparation checks the current refs
- **THEN** no nightly packaging starts
- **AND** if the change is first visible at publication, the previous Nightly remains intact

## ADDED Requirements

### Requirement: Fork nightlies produce development artifacts

Eligible fork master runs SHALL retain selected packages as Actions artifacts without distribution credentials, release publication or store delivery. They SHALL use normal nightly versioning with a stable ancestor and otherwise use `v0.0.0-nightly.<reachable commit count>.g<hash>`. Tagged builds and upstream runs SHALL remain strict.

#### Scenario: Fork with no tags

- **WHEN** a fork builds its current untagged master without tags or secrets
- **THEN** it can download an unsigned IPA, a debug-signed APK and an ad hoc signed universal Mac ZIP from the run

#### Scenario: Fork with release history

- **WHEN** a fork manually builds master one commit after its greatest stable ancestor `v1.2.3`
- **THEN** its development packages use `v1.2.3-nightly.1.g<hash>` and remain unpublished
