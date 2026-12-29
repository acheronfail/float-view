# Development reference

Float View has one responsive SvelteKit frontend and a shared Rust backend with native OS hosts. The
frontend uses the same API on each platform. Every backend implements the
small hand-written contract in `frontend/src/lib/backend/contract.ts`.

## Repository

- `frontend/` — SvelteKit, TypeScript, Tailwind, the backend contract, client,
  deterministic mock, and UI tests. `npm run build` emits one self-contained
  `build/index.html`.
- `backends/apple/` — native macOS and iOS hosts for the shared Rust backend.
- `backends/core/` — shared Rust application runtime, loopback server, Linux and Windows hosts.
- `backends/android/` — one Android application module containing the backend
  and thin WebView shell.
- `backends/sql/` — the canonical supported SQLite schemas.
- `backends/fixtures/` — immutable VESC and Refloat protocol fixtures.
- `conformance/` — the canonical black-box contract suite and programmable VESC
  simulator/orchestrator.
- `tools/vesc-test-device/` — pure ESP-IDF firmware, built with PlatformIO, that
  only bridges a serial line protocol to a fixed BLE GATT service.

See [backend ownership](../backends/README.md) for service and host boundaries.

Project-owned contributions use AGPL-3.0-or-later. Preserve third-party licences
and attribution; see [licensing and notice maintenance](licensing.md).

## Additional commands

`just --list` lists recipes; [CONTRIBUTING.md](../CONTRIBUTING.md) covers everyday
setup/build/run commands and [releases](releases.md) covers publication.
For manual BLE iteration, run `just fixture dev [port]` beside `just dev <platform>`.
The controller is at `http://127.0.0.1:11004`; see
[fixture development](../conformance/fixture-dev/README.md).
Fixture tooling needs PlatformIO Core, without a separate ESP-IDF installation.

## OpenSpec

Use OpenSpec according to [AGENTS.md](../AGENTS.md#when-to-use-openspec). Run every
CLI command with `OPENSPEC_TELEMETRY=0`. The commands below were checked with
OpenSpec 1.15.0. Commands normally resolve the nearest local `openspec/` root.
Only when a standalone store is explicitly selected, discover its ID with
`OPENSPEC_TELEMETRY=0 openspec store list --json` and retain `--store <id>` on
commands that support it. Use `status --change <name> --json` to resolve artifact
paths, schema and edit constraints, and `instructions <artifact-id>` to create
missing artifacts in dependency order. Do not write to a literal glob path.

Before declaring planning ready or starting implementation, start at `applyRequires`
and follow each artifact's `requires` transitively, including artifacts marked
`done`. Every required artifact must be `done` or explicitly `skipped`; skipped
outputs must not be created. Status is based on file existence, so a tasks file,
an apply-ready response or successful validation alone does not establish readiness.

[AGENTS.md](../AGENTS.md#completing-work) owns completion and authorization policy.
The commands below implement that workflow; they do not require separate Git phases.

Strict OpenSpec validation is required for canonical specs, archived task
completion and each implementation-ready change. Both errors and warnings block
completion. Keep each requirement body within 500 characters. Use scenarios for
specific cases, separate independent requirements and link to existing rules
where they already cover the behavior.

```sh
just spec-check                     # Canonical specs and archived task completion
just spec-check CHANGE_NAME         # One implementation-ready active change
OPENSPEC_TELEMETRY=0 openspec validate CAPABILITY --type spec --strict --no-interactive --json
```

An intentionally unfinished proposal must say so and identify its remaining
planning work. Review the existing artifacts for coherence and valid links;
validate the complete change once it has its required delta specs (or an actual
spec-free scope). Do not include unfinished drafts in ready-change validation or
set `skip_specs: true` merely to silence missing behavioral requirements.
Consequently, `validate --all` is an inventory audit that can fail on drafts,
not the routine completion gate. `just spec-check` excludes active drafts;
validate each ready change by name as well as its affected canonical specs.

Sync reads both delta and canonical specs, preserves unrelated scenarios and is
idempotent. After sync and validation, use
`OPENSPEC_TELEMETRY=0 openspec archive CHANGE_NAME --yes --skip-specs` to archive
without applying the deltas twice. Here `--skip-specs` skips only the CLI merge;
it does not replace the preceding sync or validation. Preserve required evidence
and verify the archive destination; never bypass validation to force closeout.

## Verification

Choose checks for the changed behavior and affected consumers. The policy in
[AGENTS.md](../AGENTS.md#verification) applies to implementation, review and OpenSpec
completion. Existing test coverage stays available; running every suite is not
required for each edit.

| Change                                      | Relevant checks                                                                                                                                                                                                                                                                                      |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documentation or planning only              | Review links and commands, `git diff --check`, and the [OpenSpec validation rules](#openspec) when specs or plans change. No application tests or builds.                                                                                                                                            |
| Frontend UI only                            | Focused Vitest tests (`cd frontend && npm test -- <test-file>`), `npm run check`, and relevant formatting/lint checks. `just test frontend` runs the whole frontend suite when useful. Add `npm run build` for bundle/build changes and affected browser tests for interaction or rendering changes. |
| Shared Rust logic or persistence            | From `backends/core`, run `cargo test --locked --offline -p <crate>` for affected crates and consumers, plus relevant formatting and warnings-denied Clippy checks. Use `just conformance direct` for affected public service behavior.                                                              |
| Contract, client/mock or shared integration | Update the contract, client/mock, shared implementation, both host integrations and canonical scenarios together. Run affected frontend and Rust tests, mock/direct conformance, and affected native integration coverage.                                                                           |
| Windows host                                | From `backends/core`, run `cargo test --locked --offline -p float-view-windows -p float-view-storage-fs`. [Cross-build on Linux](../CONTRIBUTING.md#windows-desktop) and verify [startup and BLE](../conformance/README.md#windows-checks) and [desktop services](#windows-desktop-checks).          |
| Linux host                                  | From `backends/core`, run `cargo test --locked --offline -p float-view-linux` and focused Clippy. See [Linux desktop checks](#linux-desktop-checks) and [Linux launch and BLE checks](../conformance/README.md#commands-and-ownership) for host changes.                                             |
| Apple or Android host                       | `just test apple` or `just test android`, or focused Swift/Gradle tests; add the affected native conformance target, startup tests or packaging checks when that boundary changes.                                                                                                                   |
| Conformance or fixture tooling              | Relevant TypeScript checks and focused runner/simulator tests; `just test conformance` for broader harness changes. `just test fixture` covers ESP32 firmware checks.                                                                                                                                |

For browser checks, first build the current frontend with `cd frontend && npm run build`,
then run the affected file from `conformance` with
`node --strip-types --test test/<name>.browser.ts` (with its Playwright browsers installed). Use native simulator/emulator
coverage when native integration is affected, not just because a frontend is
also shipped in a WebView. Package/build changes need the relevant build checks;
a pure component edit does not need clean packages for every architecture.

Run frontend builds, Vitest and SvelteKit checks sequentially: they share generated
SvelteKit files. The build validates that the embedded app and startup IDs agree.
When running multiple browser files, use `--test-concurrency=1` because their mock
servers share a port.

Automatic battery announcements also have opt-in native software replay. Build
the frontend first; for Android, configure Java/SDK tools as described in the
[Android guide](../backends/android/README.md#local-sdk-and-verification) and start
an emulator. From the repository root, run either host:

```sh
FLOAT_VIEW_NATIVE_REPLAY_HOST=macos node --strip-types --test conformance/test/announcements.native.ts
FLOAT_VIEW_NATIVE_REPLAY_HOST=android node --strip-types --test conformance/test/announcements.native.ts
```

These cases replay legacy pack and modern per-cell limits through the real
native host and shared service, then observe decoded phrases at a deterministic
speech-driver boundary, including a full one-minute repeat on each host. The
replacement drivers are compiled only into software conformance builds;
production Apple builds and Android Debug/Release builds retain native speech.
This does not establish audible output, audio routing or locked-device delivery;
use production builds for that physical checkpoint.

`just verify` retains the complete software check as an option for broad changes,
uncertain impact or an explicit full-regression request. `just test all` is also
available; neither is a default completion gate.

Physical testing is needed only for affected behavior that software cannot prove:
OS Bluetooth, permissions, lifecycle/background execution, radio timing or new
firmware interoperability. Select the relevant devices, routes and scenarios,
without rerunning unrelated physical matrices. Native visual checks do not
inherently require an ESP32/BLE run. Record missing required hardware and actual
results honestly; ordinary software-only changes need no hardware-skip report.
See [conformance/README.md](../conformance/README.md) for checkpoint procedures.

For new BMS support, follow the [compatibility audit procedure](../backends/README.md#auditing-another-vbms-wire-version).
Reusable hardware procedures and brief outcomes are in
[physical checkpoints](../conformance/physical-checkpoints/README.md).

### Release-readiness records

Follow the [evidence policy](../AGENTS.md#verification) for public summaries and
ignored local records. Distribution procedures are in [releases](releases.md)
and the linked platform guides.

### Windows desktop checks

Use an interactive test account. Start with the [Windows launch tests](../conformance/README.md#windows-checks).
Run [the native window](../CONTRIBUTING.md#windows-desktop) to check light and
dark themes, resize, F5, Save and cancellation. Close with Ctrl+W, reopen with
the tray or a second launch, and quit with Ctrl+Q. During the ESP32 background
check, verify the Recording label and a system sleep request without a display
request. Check that ending the ride releases it.

For affected services, use the app's permission settings and Windows Settings.
Restore any changed switches afterwards.

- Verify location refusal, recovery and a measured route if a provider is available.
  A manually pinned default location must never add samples.
- Trigger separate battery and temperature alerts. Check replacement and removal
  in Notification Center, including disconnect and Quit.
- With an installed English voice and a playback device, preview combined, speed
  and load announcements. Check volume, interruption and recovery after playback
  becomes unavailable.

For [Windows packages](../CONTRIBUTING.md#package-windows-downloads), check a clean
install, Start menu and optional desktop shortcuts. Verify a running app blocks
replacement. Quit, upgrade, uninstall, and open the ZIP from another directory.
Check that the recording history and settings survive each step.

### Linux desktop checks

From `backends/core`, use the [Linux build dependencies](../CONTRIBUTING.md#setup)
and run the desktop tests. The integration tests require Xvfb, xauth, a D-Bus
daemon and working WebKit subprocesses. They use a temporary backend and a
private notification service.

```sh
cargo test --locked --offline -p float-view-linux --features desktop
(
  # Keep the test bus and accessibility sockets separate from the live desktop.
  runtime=$(mktemp -d) || exit 1
  trap 'rm -rf -- "$runtime"' EXIT
  export XDG_RUNTIME_DIR="$runtime" XDG_DATA_HOME="$runtime/data" XDG_CONFIG_HOME="$runtime/config"
  export GDK_BACKEND=x11 GTK_USE_PORTAL=0 GSETTINGS_BACKEND=memory
  dbus-run-session -- xvfb-run -a cargo test --locked --offline -p float-view-linux --features desktop -- --ignored --skip live_portal
  cd ../../conformance
  FLOAT_VIEW_TEST_DESKTOP=1 dbus-run-session -- xvfb-run -a node --strip-types --test test/linux.native.ts
)
```

For a desktop smoke check, run `just run linux` from the repository root.
Close the window, launch again and verify one window reopens. With a tray,
check Open, connection and recording status and Quit. Verify Quit releases
storage. The automated desktop test uses `gdbus`, a separate debug application
ID and disposable data to exercise relaunch and Quit without a tray.
See [physical checks](../conformance/README.md#commands-and-ownership) for
closed-window recording.
Desktop notification display depends on the user's session service and settings.

For [Linux packaging](../CONTRIBUTING.md#package-linux-downloads), use a
disposable desktop account with the GNOME runtime installed. Follow the
[download instructions](linux.md#installation). Launch Flatpak from the exported
menu entry. Run the AppImage outside the checkout, then quit, move it to a path
with spaces and test both normal and extract-and-run launches. Check the icon,
embedded version, rendering and the desktop checks above in each format. Change
a setting and verify it after replacing each download. Keep AppImage and
Flatpak storage separate. Check the packaged desktop with the ESP32 for
recording across close and reopen, then quit and restore the fixture and radio.

To test [Linux speech](linux.md#ride-alerts), run the following
from `conformance/` in a desktop session. It uses disposable settings and
requests two combined previews, first muted and then at 25% app volume.
The test checks Speech Dispatcher completion. Listen for the second preview
to verify routing and audibility. Mixing depends on the desktop audio policy.

```sh
FLOAT_VIEW_TEST_SPEECH=1 node --strip-types --test test/linux.native.ts
```

For an opt-in location check, use a real desktop session with location
services enabled and the [Linux location prerequisites](linux.md#route-recording).
This test requests permission, waits for one real fix, then stops. It prints
no coordinates and creates no recording. Run it only with the user's consent.

```sh
FLOAT_VIEW_TEST_LOCATION=1 cargo test --locked --offline -p float-view-linux --features desktop location::tests::live_portal -- --ignored --exact
```

If permission fails, check whether the desktop login started a GeoClue
authorization agent. Restarting just the agent can leave the running portal
with an obsolete client. A fresh login starts both together. The portal can
supply speed without speed uncertainty, which is insufficient for calibration.
