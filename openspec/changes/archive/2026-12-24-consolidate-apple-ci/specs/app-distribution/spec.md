## MODIFIED Requirements

### Requirement: Nightlies follow the latest stable ancestor

Build apps runs SHALL serialize. Master pushes and manual master runs SHALL skip superseded commits and commits carrying a stable or numbered candidate tag. Other nightlies SHALL use the exact greatest stable ancestor version and count commits since it, publish a commit-identified rolling prerelease without changing Latest, skip unchanged successful builds and remain retryable after failure. Master/nightly runs SHALL NOT select store jobs.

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

### Requirement: Apple deliveries recover independently

Each selected Apple platform SHALL proceed independently after successful signing. A retry SHALL preserve completed deliveries and inspect Apple before any new transport. A previously attempted delivery SHALL NOT be resent on an absent or ambiguous result. A first submission on retry requires evidence that prior attempts could not have sent that platform.

#### Scenario: Partial success

- **WHEN** one platform has a matching successful receipt and the other needs recovery
- **THEN** retry skips the completed upload and handles the other independently
- **AND** manual tagged delivery can select either platform alone with a fresh build number

#### Scenario: No runner assigned

- **WHEN** signing or delivery never ran for that platform and Apple confirms the number is unused
- **THEN** a retry can make its first submission

#### Scenario: Uncertain submission

- **WHEN** Apple has no visible build and prior transport cannot be excluded
- **THEN** delivery stops without sending again
