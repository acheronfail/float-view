# Spec Delta

## MODIFIED Requirements

### Requirement: Fork nightlies produce development artifacts

Eligible fork master runs SHALL retain selected packages as Actions artifacts without distribution credentials, release publication or store delivery. They SHALL use normal nightly versioning with a stable ancestor and otherwise use `v0.0.0-nightly.<reachable commit count>.g<hash>`. Tagged builds and upstream runs SHALL remain strict.

#### Scenario: Fork with no tags

- **WHEN** a fork builds its current untagged master without tags or secrets
- **THEN** it can download an unsigned IPA, a debug-signed APK, an ad hoc signed universal Mac ZIP, both Linux packages and both Windows packages from the run

#### Scenario: Fork with release history

- **WHEN** a fork manually builds master one commit after its greatest stable ancestor `v1.2.3`
- **THEN** its development packages use `v1.2.3-nightly.1.g<hash>` and remain unpublished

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

### Requirement: Installation guidance explains every distribution route

The README SHALL link to verified live iOS App Store, Google Play and Mac App Store listings and retain instructions for iOS sideloading, Android APK installation, direct macOS installation, Linux and Windows downloads and source builds. It SHALL identify Float View as open source under AGPL-3.0-or-later and explain that paid app purchases support development and distribution fees. Store links SHALL appear only when their listings are available.

#### Scenario: User chooses how to install

- **WHEN** a user reads the README after all three store listings are live
- **THEN** each store platform has its store link and relevant non-store installation route, with links to the source and licence and a clear explanation of purchase support

#### Scenario: One store has not launched

- **WHEN** a store listing is unavailable or still awaiting approval
- **THEN** the README retains working download instructions and does not present a placeholder or unavailable listing as an install link

## ADDED Requirements

### Requirement: Windows desktop releases

Windows releases SHALL include a per-user installer and a portable ZIP with the same versioned desktop app, icon and licence notices. Both SHALL run away from the source tree and preserve user recordings across upgrades and removal. Installation SHALL provide a Start menu shortcut and an uninstall route. Publication SHALL require both verified artifacts for a selected Windows build.

#### Scenario: Launch a download

- **WHEN** the user installs Float View or moves an extracted ZIP on a supported system with WebView2
- **THEN** it opens the embedded app without development tools, store credentials or administrator access

#### Scenario: Incomplete Windows build

- **WHEN** a selected Windows build or package check fails or one artifact is missing
- **THEN** GitHub release publication cannot replace existing downloads
