# Spec Delta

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

- **WHEN** release preview, tag creation, build preparation or publication cannot find a reachable stable `vX.Y.Z` tag, strictly earlier in version for a tagged build
- **THEN** the operation stops before confirmation, tag creation, packaging or publication and instructs the operator to fetch complete history and tags
- **AND** candidate, nightly and unrelated tags cannot substitute for a stable base

### Requirement: Store publication is explicit and traceable

Store jobs SHALL use Release packages from stable `vX.Y.Z` or numbered `vX.Y.Z-rc.N` tags (positive N), recording source/version/native build identity. Master, nightly and PR runs SHALL NOT select them. Credentials SHALL remain in tag-restricted environments with explicit upload readiness. Apple and Android signing and enabled delivery SHALL proceed without required reviewers. Retries SHALL inspect prior Apple state before resubmission.

#### Scenario: Master commit is built

- **WHEN** master is pushed or manually built, including a request for store preparation
- **THEN** store jobs are skipped or the invalid request is rejected before store credentials are used; ordinary sideload nightlies remain available

#### Scenario: Release helper pushes a stable tag

- **WHEN** `just release ...` pushes a valid stable tag on master history
- **THEN** its run selects independent protected store jobs and all newly built packages share its native number, without automatically inviting testers or submitting review

#### Scenario: Prepare TestFlight before stable publication

- **WHEN** `just release candidate` runs on clean master matching origin/master
- **THEN** it pushes the next immutable numbered candidate for the next patch unless the operator selects a different semantic bump
- **AND** its Release builds share the CI native number, keep Apple marketing version vX.Y.Z, publish a separate GitHub prerelease without changing Latest/Nightly, and use the same tag-restricted store signing/upload readiness gates

#### Scenario: Signing proceeds without manual approval

- **WHEN** a stable or RC tag selects a ready Apple or Android signing job
- **THEN** signing and enabled delivery proceed without environment approval while tag restrictions, credential separation and readiness gates remain enforced

#### Scenario: Retry an existing stable release

- **WHEN** a deliberate manual check/retry targets an existing stable or candidate release tag
- **THEN** it can allocate a fresh run/native number for the same source and marketing version without replacing published GitHub downloads

#### Scenario: Correct source after submission

- **WHEN** source changes are needed after a release was tagged
- **THEN** a new candidate or stable release tag is created through `just release ...`; published tags are not moved

#### Scenario: Rebuild an already processed version

- **WHEN** a corrected binary is needed after its previous build identifier was consumed
- **THEN** the new upload retains the intended marketing version, uses a newer native identifier and records its exact source

#### Scenario: One CI run builds several platforms

- **WHEN** a Build apps workflow run produces sideload and selected store packages
- **THEN** all packages use the same native build identifier, derived from the retained workflow run counter, and build records identify the source revision and exact CI run URL

#### Scenario: Missing upload credentials

- **WHEN** a store-upload credential is unavailable
- **THEN** submission fails explicitly without falling back to development signing or blocking independently valid sideload publication

## ADDED Requirements

### Requirement: Nightlies follow the latest stable ancestor

Master pushes and manual master runs SHALL resolve commit-identified rolling nightly prereleases without marking them latest. Nightlies SHALL use the next patch after the greatest stable ancestor and count commits since that tag. Unchanged successful commits SHALL skip ordinary nightly rebuilding. Master/nightly runs SHALL NOT select store jobs. Failed publication SHALL remain retryable.

#### Scenario: Development after a minor release

- **WHEN** three commits follow `v1.2.0`
- **THEN** the build uses `v1.2.1-nightly.3.g<source-hash>` without creating a stable tag

#### Scenario: Unchanged source or failed build

- **WHEN** the current commit already has a successfully published Nightly, or a platform build fails
- **THEN** ordinary unchanged builds are skipped, and failures do not replace the last successful Nightly

## REMOVED Requirements

### Requirement: Historical development releases receive one cleanup

**Reason** The approved cleanup was completed and verified.

**Migration** Retain the archived evidence and preserve published stable releases.

### Requirement: Version one is reserved until acceptance

**Reason** The first stable release shipped.

**Migration** Apply the ongoing candidate, signing, delivery and manual promotion rules to subsequent releases.

### Requirement: Nightlies identify development commits

**Reason** The launch-only nightly target and tag cleanup scenario are obsolete.

**Migration** Nightlies follow the latest stable ancestor and retain the existing skip and retry rules.
