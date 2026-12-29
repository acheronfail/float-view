# Tasks

## 1. Production builds

- [x] 1.1 Make release frontend loading relocatable and stage validated icons, launcher, metadata, version and legal files.
- [x] 1.2 Build the Flatpak bundle with scoped access and build the AppImage with portable runtime dependencies.
- [x] 1.3 Select, verify and retain the pair through the existing versioned GitHub release workflow. Update installation and contributor instructions.

## 2. Verification

- [x] 2.1 Run packaging and release selection tests including missing assets, skip markers, forks and publication recovery.
- [x] 2.2 Validate installed and relocated packages, desktop behavior, fixture recording, data retention and cleanup. Record actual coverage and limits.

## Evidence

- [Local production build](../../../../backends/linux/package.sh) of `v1.10.1-nightly.3.gfae18cddffe5` from the working tree passed desktop and AppStream validation, Flatpak reimport and OSTree verification, and AppImage extraction and linked-library checks. The downloaded binaries matched each other and contained the prepared frontend.
- [Desktop checks](../../../../docs/development.md#linux-desktop-checks) passed on one x86-64 KDE host. Both packages rendered, retained settings across replacement, completed speech previews and sent a notification. The exported Flatpak launcher, relocated AppImage, FUSE and extract-and-run worked. Location correctly reported disabled. No live fix, forced suspend or other distribution was tested.
- Each package passed three ESP32 closed-window recording runs. The same session gained durable samples, the tray reported recording, and KDE registered and released suspend inhibition. Quit, fixture reset, radio restoration and temporary install cleanup were verified.
- The release suites passed 74 Node and 109 Python tests. Rust host tests, Clippy, WebKit recovery, notification integration and native lifecycle checks passed. Workflow lint matched the existing queue and custom runner warnings. GitHub behavior was exercised locally with fixtures. No hosted run or publication.
