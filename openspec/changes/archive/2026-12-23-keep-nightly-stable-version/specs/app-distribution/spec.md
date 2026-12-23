# Spec Delta

## MODIFIED Requirements

### Requirement: Nightlies follow the latest stable ancestor

Master pushes and manual master runs SHALL resolve commit-identified rolling nightly prereleases without marking them latest. Nightlies SHALL use the exact version of the greatest stable ancestor and count commits since that tag. Unchanged successful commits SHALL skip ordinary nightly rebuilding. Master/nightly runs SHALL NOT select store jobs. Failed publication SHALL remain retryable.

#### Scenario: Development after a minor release

- **WHEN** three commits follow `v1.2.0`
- **THEN** the build uses `v1.2.0-nightly.3.g<source-hash>` without creating a stable tag

#### Scenario: Unchanged source or failed build

- **WHEN** the current commit already has a successfully published Nightly, or a platform build fails
- **THEN** ordinary unchanged builds are skipped, and failures do not replace the last successful Nightly

### Requirement: Nightly releases use sortable version tags

The rolling Nightly prerelease SHALL reference its full SemVer display-version tag, which sorts below its stable base under SemVer. Updates SHALL retain one Nightly release identity and replace its asset set. Nightly tags SHALL identify immutable source commits, and pushing them SHALL NOT trigger a stable-release build.

#### Scenario: Development nightly follows a stable release

- **WHEN** a nightly based on `v0.1.49` is published
- **THEN** its release tag is `v0.1.49-nightly.<count>.g<hash>`, it remains a prerelease and `v0.1.49` retains the stable Latest designation
