# Proposal

## Why

Linux users need downloadable, relocatable builds that follow the same versioning, publication and recovery policy as the existing GitHub assets.

## What Changes

- Embed the prepared frontend in native release builds, removing the runtime checkout dependency.
- Build x86-64 Flatpak and AppImage packages with launcher metadata, artwork and legal notices.
- Treat both downloads as one Linux selection for standard releases and fork artifacts. Document installation and validation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-distribution` gains Linux packages and the corresponding platform selection, verification and installation rules.

## Impact

Linux host, distribution scripts, workflow, tests and documentation. No change to the public app contract, storage format, other package contents or store delivery. No new store, remote publication, updater, signing service or additional architectures.
