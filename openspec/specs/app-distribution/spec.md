# App distribution

## Purpose

Define predictable app versions and downloadable builds for continuous development and deliberate releases across every supported host.

## Requirements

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

### Requirement: Fork nightlies produce development artifacts

Eligible fork master runs SHALL retain selected packages as Actions artifacts without distribution credentials, release publication or store delivery. They SHALL use normal nightly versioning with a stable ancestor and otherwise use `v0.0.0-nightly.<reachable commit count>.g<hash>`. Tagged builds and upstream runs SHALL remain strict.

#### Scenario: Fork with no tags

- **WHEN** a fork builds its current untagged master without tags or secrets
- **THEN** it can download an unsigned IPA, a debug-signed APK, an ad hoc signed universal Mac ZIP, both Linux packages and both Windows packages from the run

#### Scenario: Fork with release history

- **WHEN** a fork manually builds master one commit after its greatest stable ancestor `v1.2.3`
- **THEN** its development packages use `v1.2.3-nightly.1.g<hash>` and remain unpublished

### Requirement: Native build identity is independent

All platform builds SHALL receive the same display version, numeric marketing version and independent positive native build number. Numeric build identifiers SHALL continue across major/minor changes. The Settings home subtitle and package filenames SHALL include the full display version. The About page SHALL omit the display version. Apple marketing versions SHALL omit prerelease suffixes.

#### Scenario: Minor bump with continuing build number

- **WHEN** build 60 packages `v0.2.0` after build 59 of `v0.1.50`
- **THEN** every native package uses build 60 and marketing version `0.2.0`, while the Settings home subtitle shows `v0.2.0`

### Requirement: Publication remains bounded and recoverable

GitHub distribution SHALL publish only after all selected sideload packages succeed, serialize publication, retain only the current Nightly asset set and preserve stable history. A stable or candidate rerun SHALL resume a draft or leave an already published release intact. Missing release metadata SHALL be distinguished from API or authentication failure. Store submission SHALL be independently retryable and SHALL NOT gate GitHub publication.

#### Scenario: Selected platform fails

- **WHEN** one platform is skipped and a selected platform fails
- **THEN** publication does not proceed

#### Scenario: Interrupted nightly publication

- **WHEN** uploading or publishing a new Nightly fails
- **THEN** existing successful assets are retained until replacement uploads succeed and a later run can retry

#### Scenario: Store review is delayed

- **WHEN** a store rejects, delays or fails processing a submission
- **THEN** completed GitHub downloads remain available and unaffected stores can proceed independently

### Requirement: Nightly releases use sortable version tags

The rolling Nightly prerelease SHALL reference its full SemVer display-version tag, which sorts below its stable base under SemVer. Updates SHALL retain one Nightly release identity and replace its asset set. Nightly tags SHALL identify immutable source commits, and pushing them SHALL NOT trigger a stable-release build.

#### Scenario: Development nightly follows a stable release

- **WHEN** a nightly based on `v0.1.49` is published
- **THEN** its release tag is `v0.1.49-nightly.<count>.g<hash>`, it remains a prerelease and `v0.1.49` retains the stable Latest designation

### Requirement: Source commits can skip platform distribution

Build apps SHALL honor exact `[skip ios]`, `[skip android]`, `[skip macos]`, `[skip linux]` and `[skip windows]` markers in the source commit message. Each marker SHALL skip its platform's sideload packaging, store signing and store delivery, including on tagged manual runs. Markers SHALL combine independently. A partial stable release SHALL preserve the existing Latest designation.

#### Scenario: Android-only stable release

- **WHEN** the stable tag's source commit contains `[skip ios]`, `[skip macos]`, `[skip linux]` and `[skip windows]`
- **THEN** only Android packaging and any enabled Android store delivery proceed, and GitHub publishes the APK without changing Latest

#### Scenario: All platforms are skipped

- **WHEN** the source commit contains all five markers
- **THEN** no platform is packaged or delivered and no GitHub release is published

#### Scenario: Skip marker exists only on an ancestor

- **WHEN** the source commit has no skip markers and an earlier commit has one
- **THEN** the earlier marker does not suppress any platform

### Requirement: Sideload distribution remains available

Stable, candidate and nightly GitHub releases SHALL retain an unsigned iOS IPA for sideloading, a signed Android APK, a universal macOS ZIP, x86-64 Linux Flatpak and AppImage downloads and an x64 Windows installer and portable ZIP. Contributors SHALL retain documented local source-build commands without store-upload credentials. Store packages SHALL use the same application owners and shared frontend as corresponding sideload packages.

#### Scenario: Download without a store account

- **WHEN** a user selects a GitHub release
- **THEN** all platform downloads have installation instructions and do not depend on an approved store listing

### Requirement: Relocatable Linux releases

Both Linux packages SHALL launch the native desktop host with the same embedded versioned frontend without access to the checkout. Each SHALL include a desktop entry, application icons, metadata and licence notices. GitHub publication SHALL require both artifacts whenever Linux is selected and SHALL NOT require a Linux store account.

#### Scenario: Installed or moved download

- **WHEN** a user installs the bundle or moves the executable to another directory
- **THEN** Float View opens its embedded frontend and supports normal desktop activation, background recording and Quit
- **AND** each format keeps saved data outside its installation across replacements

#### Scenario: Incomplete Linux build

- **WHEN** Linux is selected but either package is missing or fails verification
- **THEN** the release cannot replace existing downloads

### Requirement: Windows desktop releases

Windows releases SHALL include a per-user installer and a portable ZIP with the same versioned desktop app, icon and licence notices. Both SHALL run away from the source tree and preserve user recordings across upgrades and removal. Installation SHALL provide a Start menu shortcut and an uninstall route. Publication SHALL require both verified artifacts for a selected Windows build.

#### Scenario: Launch a download

- **WHEN** the user installs Float View or moves an extracted ZIP on a supported system with WebView2
- **THEN** it opens the embedded app without development tools, store credentials or administrator access

#### Scenario: Incomplete Windows build

- **WHEN** a selected Windows build or package check fails or one artifact is missing
- **THEN** GitHub release publication cannot replace existing downloads

### Requirement: Installation guidance explains every distribution route

The README SHALL link to verified live iOS App Store, Google Play and Mac App Store listings and retain instructions for iOS sideloading, Android APK installation, direct macOS installation, Linux and Windows downloads and source builds. It SHALL identify Float View as open source under AGPL-3.0-or-later and explain that paid app purchases support development and distribution fees. Store links SHALL appear only when their listings are available.

#### Scenario: User chooses how to install

- **WHEN** a user reads the README after all three store listings are live
- **THEN** each store platform has its store link and relevant non-store installation route, with links to the source and licence and a clear explanation of purchase support

#### Scenario: One store has not launched

- **WHEN** a store listing is unavailable or still awaiting approval
- **THEN** the README retains working download instructions and does not present a placeholder or unavailable listing as an install link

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

### Requirement: Distribution packages exclude development entry points

Stable sideload and store packages SHALL exclude test-host launch modes, external frontend/root/port overrides, fixture selection and destructive test reset controls. Development and conformance builds SHALL retain their documented capabilities behind explicit build configuration. Normal diagnostics SHALL remain bounded and redact private data.

#### Scenario: Launch a Release Mac with test options

- **WHEN** a Release package is launched with development host arguments or environment overrides
- **THEN** those options cannot replace its frontend, storage root, listener configuration or application lifecycle

### Requirement: Store packages satisfy platform boundaries

Store artifacts SHALL include platform distribution signatures, required metadata and declarations. The macOS store app SHALL operate inside App Sandbox; Android SHALL publish an App Bundle and validate native page-size compatibility. macOS direct downloads SHALL use Developer ID signing, hardened runtime and notarization when the production distribution identities are provisioned.

#### Scenario: Sandboxed Mac operation

- **WHEN** a user connects hardware, renders the frontend, records, restarts, imports or exports in the sandboxed store app
- **THEN** permitted operations succeed without broad filesystem exceptions or a second application runtime

#### Scenario: Direct Mac download

- **WHEN** a user downloads the production direct-distribution ZIP onto a clean supported Mac
- **THEN** signature and notarization validation succeed without requiring removal of quarantine attributes

### Requirement: Apple releases finish without another Mac after signing

A full tagged release SHALL request at most two hosted Macs per attempt, one for direct downloads and one for protected store signing. Each signed package SHALL pass native verification before handoff. Protected Linux delivery SHALL verify the exact package and record against signing evidence for the same run, source, build, platform and attempt before submission. A platform failure SHALL NOT prevent delivery of a verified peer.

#### Scenario: Both packages are ready

- **WHEN** both Apple store packages pass native verification
- **THEN** delivery and processing checks proceed without acquiring a Mac or exposing upload credentials to signing

#### Scenario: Only one platform signs successfully

- **WHEN** one signing step fails after the other package is retained
- **THEN** the verified package remains eligible for delivery and the failure remains visible
- **AND** recovery preserves the original verified binary and its delivery history

#### Scenario: Package or evidence mismatch

- **WHEN** the package or its record differs from the protected signing output
- **THEN** delivery fails before sending that package to Apple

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

### Requirement: Google internal delivery follows verified Android signing

Google delivery SHALL consume the exact verified signed AAB from its CI run after
successful Android signing, with separate credential storage and explicit readiness.
It SHALL write only the internal track and SHALL NOT manage testers or promote
closed/production releases. Delivery failure SHALL NOT gate sideload publication.

#### Scenario: A ready Android release uploads automatically

- **WHEN** a stable/RC tag requests upload and Android signing succeeds
- **THEN** enabled delivery verifies the source/run/build/hash/signature, uploads once and confirms the matching completed internal release, without an environment approval

#### Scenario: Google delivery is interrupted

- **WHEN** an upload or commit has an ambiguous result
- **THEN** a retry inspects remote version-code/hash and any retained edit before new mutations; conflicting, newer or unobservable builds fail actionably without blind re-upload or cancelling existing review

### Requirement: Explicit store screenshot updates

Local tooling SHALL preview generated screenshot changes without changing a listing. Only explicit application may replace the selected Float View screenshot groups for an existing locale and editable target. It SHALL validate bounded input, preserve order, skip unchanged groups, verify results and leave unrelated metadata and binary delivery untouched.

#### Scenario: Preview a changed gallery

- **WHEN** a user previews an older listing
- **THEN** the tool reports differences and discards any temporary store edit without committing

#### Scenario: Apply an ordered set

- **WHEN** an authorized user applies a complete gallery
- **THEN** the selected groups match the numbered files and repeating the operation skips matching groups

#### Scenario: Invalid input or missing target

- **WHEN** a selected folder is incomplete or a required version or locale is absent
- **THEN** the tool identifies the blocker before replacing screenshots

#### Scenario: Interrupted update

- **WHEN** processing fails or a write outcome is uncertain
- **THEN** the tool stops, reports the affected scope without credentials and directs the user to inspect state before retrying

### Requirement: Apple header and search artwork

Generated store exports SHALL include separate iOS product page header and search results images using the exported dashboard and ride charts. The screenshot workflow SHALL preview and verify these independently, preserve unrelated placements and skip matching images. An export without artwork SHALL leave both slots unchanged.

#### Scenario: Both placements share a display profile

- **WHEN** one image differs and the other matches
- **THEN** only the changed placement is replaced on explicit application without reordering screenshots

#### Scenario: Incomplete or incompatible input

- **WHEN** artwork is incomplete, fails validation or targets a video
- **THEN** stop before replacing any placement
