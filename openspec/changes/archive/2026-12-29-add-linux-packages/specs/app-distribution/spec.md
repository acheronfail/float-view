## ADDED Requirements

### Requirement: Relocatable Linux releases

Both Linux packages SHALL launch the native desktop host with the same embedded versioned frontend without access to the checkout. Each SHALL include a desktop entry, application icons, metadata and licence notices. GitHub publication SHALL require both artifacts whenever Linux is selected and SHALL NOT require a Linux store account.

#### Scenario: Installed or moved download

- **WHEN** a user installs the bundle or moves the executable to another directory
- **THEN** Float View opens its embedded frontend and supports normal desktop activation, background recording and Quit
- **AND** each format keeps saved data outside its installation across replacements

#### Scenario: Incomplete Linux build

- **WHEN** Linux is selected but either package is missing or fails verification
- **THEN** the release cannot replace existing downloads

## MODIFIED Requirements

### Requirement: Fork nightlies produce development artifacts

Eligible fork master runs SHALL retain selected packages as Actions artifacts without distribution credentials, release publication or store delivery. They SHALL use normal nightly versioning with a stable ancestor and otherwise use `v0.0.0-nightly.<reachable commit count>.g<hash>`. Tagged builds and upstream runs SHALL remain strict.

#### Scenario: Fork with no tags

- **WHEN** a fork builds its current untagged master without tags or secrets
- **THEN** it can download an unsigned IPA, a debug-signed APK, an ad hoc signed universal Mac ZIP and both Linux packages from the run

#### Scenario: Fork with release history

- **WHEN** a fork manually builds master one commit after its greatest stable ancestor `v1.2.3`
- **THEN** its development packages use `v1.2.3-nightly.1.g<hash>` and remain unpublished

### Requirement: Source commits can skip platform distribution

Build apps SHALL honor exact `[skip ios]`, `[skip android]`, `[skip macos]` and `[skip linux]` markers in the source commit message. Each marker SHALL skip its platform's sideload packaging, store signing and store delivery, including on tagged manual runs. Markers SHALL combine independently. A partial stable release SHALL preserve the existing Latest designation.

#### Scenario: Android-only stable release

- **WHEN** the stable tag's source commit contains `[skip ios]`, `[skip macos]` and `[skip linux]`
- **THEN** only Android packaging and any enabled Android store delivery proceed, and GitHub publishes the APK without changing Latest

#### Scenario: All platforms are skipped

- **WHEN** the source commit contains all four markers
- **THEN** no platform is packaged or delivered and no GitHub release is published

#### Scenario: Skip marker exists only on an ancestor

- **WHEN** the source commit has no skip markers and an earlier commit has one
- **THEN** the earlier marker does not suppress any platform

### Requirement: Sideload distribution remains available

Stable, candidate and nightly GitHub releases SHALL retain an unsigned iOS IPA for sideloading, a signed Android APK, a universal macOS ZIP and x86-64 Linux Flatpak and AppImage downloads. Contributors SHALL retain documented local source-build commands without store-upload credentials. Store packages SHALL use the same application owners and shared frontend as corresponding sideload packages.

#### Scenario: Download without a store account

- **WHEN** a user selects a GitHub release
- **THEN** all platform downloads have installation instructions and do not depend on an approved store listing

### Requirement: Installation guidance explains every distribution route

The README SHALL link to verified live iOS App Store, Google Play and Mac App Store listings and retain instructions for iOS sideloading, Android APK installation, direct macOS installation, Linux downloads and source builds. It SHALL identify Float View as open source under AGPL-3.0-or-later and explain that paid app purchases support development and distribution fees. Store links SHALL appear only when their listings are available.

#### Scenario: User chooses how to install

- **WHEN** a user reads the README after all three store listings are live
- **THEN** each store platform has its store link and relevant non-store installation route, with links to the source and licence and a clear explanation of purchase support

#### Scenario: One store has not launched

- **WHEN** a store listing is unavailable or still awaiting approval
- **THEN** the README retains working download instructions and does not present a placeholder or unavailable listing as an install link
