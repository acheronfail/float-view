# Conformance

This directory owns canonical black-box contract tests, software VESC simulation
and physical orchestration. Host adapters launch/tunnel/clean up; scenarios and
assertions remain shared. The ESP32 is only a serial/BLE byte bridge.

## Commands and ownership

Run from `conformance/`:

```sh
npm ci
npm test
npm run test:methods
npm run mock
npm run direct
node --strip-types --test test/linux.native.ts
FLOAT_VIEW_PHYSICAL_SCENARIOS=identity,guest,direct,unexpected-disconnect,control-direct,ride,explicit-can npm run physical -- linux <fixture-port>
npm run physical -- linux-desktop <fixture-port>
npm run physical -- macos <fixture-port>
npm run physical -- android <fixture-port> <adb-serial>
npm run physical -- ios <fixture-port> <device-id>
```

`npm run test:methods` type-checks the contract coverage map and runs its mock and
direct scenarios together, including calibration and temporary app-data transfers.

`direct` uses the production Rust service with synthetic OS facts. `macos`, `ios`
and `android` use software native hosts. Select coverage with the root
[verification policy](../AGENTS.md#verification).

The `linux` checks use the [Linux host](../CONTRIBUTING.md#setup) in browser
mode with a temporary XDG data directory. The launch test needs no radio. For physical checks enable
Bluetooth and use the serial port of the flashed ESP32 bridge. Run `identity`
before scenarios that need an existing saved board, including `explicit-can`.
Rebuild the frontend after UI changes with `npm --prefix ../frontend run build`.

The `linux-desktop` check needs a graphical session, session D-Bus, `gdbus`
and the native build dependencies. It uses isolated data, closes the window
during an ESP32 ride and checks ongoing telemetry, session identity and
committed sample growth after relaunch. Location stays off for this check.
On a compatible desktop check the tray and power manager during recording
and verify the suspend request disappears afterward. See the
[desktop checks](../docs/development.md#linux-desktop-checks) for a radio-free test.

Native runners discover OS-assigned loopback endpoints: macOS publishes readiness
on stdout; debug Android and iOS hosts publish only the port in app-private
`files/backend-port` and `Library/Caches/backend-port` respectively. ADB allocates
a host forwarding port; physical iOS uses a monitored loopback-only proxy. Host
and device ports can differ, so authenticated requests retain the device origin.
Cleanup removes only the target's own forwarding resources. Development uses the
same discovery helpers; Vite receives connection and authentication origins separately.

Run `FLOAT_VIEW_CONFORMANCE_SCENARIOS=startup npm run macos` (or `ios`/`android`)
for native HTML appearance and frontend recreation checks without BLE interaction.
These software checks complement the early-script browser tests and do not establish
physical launch appearance.

| Location                 | Responsibility                                   |
| ------------------------ | ------------------------------------------------ |
| `src/method-coverage.ts` | Contract methods and their required scenarios    |
| `src/suite.ts`           | Canonical public-contract scenarios              |
| `fixture/`               | Reusable protocol simulation and topology        |
| `fixture-dev/`           | Manual fixture controller                        |
| `test/*.test.ts`         | Harness and simulator tests                      |
| `test/*.browser.ts`      | Chromium/WebKit interaction and rendering checks |
| `physical-checkpoints/`  | Reusable procedures and brief outcomes           |

Build the frontend before browser tests; use the
[development guide](../docs/development.md#verification) for commands, shared-port
serialization and macOS sandbox requirements. Test files own their detailed
assertion inventories; public behavior is specified under [OpenSpec](../openspec/specs/).

## Windows checks

On Windows, use the [Windows desktop setup](../CONTRIBUTING.md#windows-desktop)
and run the commands below in `conformance/`. The runner builds with Cargo by
default. To test a prebuilt executable instead, set `$env:FLOAT_VIEW_WINDOWS_EXE`
to its full path. Both routes use a temporary local data directory.

```powershell
node --strip-types --test --test-concurrency=1 test/windows.native.ts test/windows.desktop.ts
```

The browser tests check reload, settings persistence and rejection of a
directory junction without scanning. Set `$env:FLOAT_VIEW_TEST_EDGE = '1'`
to include the installed Microsoft Edge browser. The desktop tests need an
interactive Windows session, the WebView2 Runtime and a debug build. They check
rendering, navigation, reload, native export and credential rotation on reopen.
They operate the real Save dialog in a disposable directory. Leave the dialog
alone until the test finishes.

For the physical check, give Windows access to a BLE adapter and the flashed
ESP32 serial bridge. Substitute its actual COM port for `COM5`. The ride check
disconnects the browser client during recording, checks that the same session
has more samples on reconnection and downloads its CSV archive.

```powershell
$env:FLOAT_VIEW_PHYSICAL_SCENARIOS = 'identity,guest,direct,unexpected-disconnect,ride,explicit-can'
npm run physical -- windows COM5
$env:FLOAT_VIEW_PHYSICAL_SCENARIOS = 'background'
npm run physical -- windows-desktop COM5
Remove-Item Env:FLOAT_VIEW_PHYSICAL_SCENARIOS
```

The desktop check closes the window, observes continued telemetry, reopens the
same recording and saves its CSV archive. Check the tray and power request as
described in [desktop checks](../docs/development.md#windows-desktop-checks).
Verify radio off and recovery separately. Restore the radio and fixture to their
original state and keep detailed results in the ignored physical testing directory.

## Live viewport rendering

`npm run test:live-viewports` builds and captures the Live and detailed views in
Chromium/WebKit. Open `generated/live-viewports/index.html` for the gallery, PNGs,
contact sheets and geometry reports; `FLOAT_VIEW_VIEWPORT_OUTPUT` overrides output.
For Custom, run `node --strip-types --test test/custom-dashboard.browser.ts` after
building. Its captures go to `generated/custom-dashboard/`.

Viewport emulation does not establish physical safe areas, hinge behavior or
fold-device gesture integration.

## Store screenshots

From the repository root, run `just store-screenshots`. It builds the current
frontend, captures the shared UI in WebKit, and prints a new
`.local/store-screenshots-<timestamp>/` upload folder containing six JPEGs per
device: `ios/iphone/`, `ios/ipad/`, `ios/iphone-duo-outer/`, `macos/mac/`,
`android/phone/` and `android/tablet/`. Only the corrected outer-display Duo
layout is included. The iPhone dashboard and ride charts also supply the
[Apple artwork renderer](src/store-artwork.mjs), which writes the product page
header and search results PNGs under `ios/creative/`. Existing output folders
are never overwritten.

The command requires ImageMagick 7 (`magick`) plus the frontend/conformance dependencies and Playwright WebKit
from `just setup`. Its recorded input is intentionally local: place the sanitized
ride JSON at `.local/store-screenshots-input/ride-sanitized.json`. That file is
already prepared in the screenshot author's checkout. The JSON contains `meta`,
`marker`, `fields` and `samples`, as consumed by
[store-screenshots.mjs](src/store-screenshots.mjs); it must omit GPS and private
identifiers. To select another output directory or sanitized ride:

```sh
just store-screenshots .local/store-screenshots-review /path/to/ride-sanitized.json
```

The script keeps raw captures, a gallery and source/data hashes separately under
ignored `conformance/generated/store-screenshots/`. Captures use anonymized ride
telemetry with illustrative BMS readings, setup and tunes. Android exports reuse
the shared captures; Duo uses the measured native CI geometry fixture to activate
side controls. These browser assets omit native OS chrome and do not establish
new native-device or folding evidence. Follow the macOS browser sandbox and build
serialization rules in the [development guide](../docs/development.md#verification).

### Update store listings

Use a trusted local checkout with Python 3, ImageMagick 7 (`magick`), Node and
OpenSSL. From the repository root, set `folder` to the reviewed export. For
example, if you generated it with the command above, run the following.

```sh
folder=.local/store-screenshots-review
python3 -B .github/scripts/store-screenshots.py --local-only "$folder"
just store-screenshots-diff "$folder" ios
just store-screenshots-diff "$folder" google
```

Preview defaults to the newest timestamped export when invoked without arguments.
Both recipes accept a folder, a target (`ios`, `macos`, `apple`, `google` or
`all`, default `all`) and an optional existing locale such as `en-AU`. Each
app defaults to its primary language. Confirm the locale matches the screenshots.
Upload requires an explicit folder. Run **one** of these commands after review.

```sh
just store-screenshots-upload "$folder" ios
just store-screenshots-upload "$folder" macos
just store-screenshots-upload "$folder" google
just store-screenshots-upload "$folder" all
```

Use separate local credentials from a secret manager. Keep the tag-only binary
delivery credentials and permissions unchanged. Export only the variables for
your selected stores and keep private keys out of Git, command arguments and logs.

- **Apple** — Create the next version for each selected platform in App Store
  Connect and leave it in **Prepare for Submission**. An existing version in
  **Developer Rejected** also works. Use a team API key with
  screenshot editing rights (for example, App Manager). Set `ASC_API_KEY_ID`,
  `ASC_API_ISSUER_ID` and `ASC_API_PRIVATE_KEY_BASE64` (base64 of the complete
  .p8). The tool resolves Float View by bundle ID. The first sync replaces
  manually named placements in the targeted device groups. Later runs recognize
  library images by their hash-based filenames. Old library assets remain
  available. Review both PNGs when targeting iOS. Older exports without
  `ios/creative/` leave those placements alone. See [Apple placements](https://developer.apple.com/documentation/appstoreconnectapi/placing-assets-on-your-app-store-surfaces).
- **Google Play** — Enable the [Developer API](https://developers.google.com/android-publisher/getting_started)
  and use a dedicated service account. In **Users and permissions**, select or
  invite its `client_email`. Under **App permissions**, select **Float View**
  and grant **View app information (read-only)** and **Manage store presence**.
  Save or send the invitation. This [permission](https://support.google.com/googleplay/android-developer/answer/9844686?hl=en)
  also covers pricing and distribution. Set `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`
  to the raw JSON key. Both 7-inch and 10-inch galleries use the tablet export.
  Even preview opens and discards a [Play edit](https://developers.google.com/android-publisher/edits),
  invalidating any previous edit by that identity. Avoid concurrent console and API
  changes. Upload commits the edit and may send changes for review. It stops if
  changes are already in review.

Apple updates are incremental. An interruption can leave a partial gallery or
a pending asset. Check the affected store and run the diff again before retrying.
For a failed reservation, inspect the hash-named file in Asset Library. No
command creates a release, uploads binaries or submits an Apple version for review.

## On-demand native layout captures

`Capture iOS layout` is manually dispatched for pushed `apple-duo/*` branches;
other branches/tags are rejected by the job guard. It is separate from ordinary
checks and release builds:

```sh
gh workflow run capture-ios-layout.yml --ref apple-duo/side-controls
```

Pass `-f verify_device_build=true` for the optional unsigned device-SDK build.
Download `ios-layout-<run-id>` for native screenshots and geometry/source reports;
keep useful captures under ignored `.local/physical-testing/ios-layout/`.
The diagnostic accepts the agreement only in its opted-in Debug simulator.
It performs no device-data, release-signing or physical BLE work.

The [workflow](../.github/workflows/capture-ios-layout.yml) controls SDK/runtime and
artifact reuse. Frontend-only captures can reuse a native app only when its
recorded native-input key matches. Artifacts expire; do not assume a warm build.
For local frontend iterations using captured bounds, run from the repository root:

```sh
(cd frontend && npm run build)
(cd conformance && node --strip-types --test test/side-controls.browser.ts)
```

These previews exclude native status UI; simulator captures are not physical validation.

## Interactive fixture development

Run `just fixture dev [port]` beside `just dev <platform>`. The controller opens
at `http://127.0.0.1:11004`; see [fixture-dev/README.md](fixture-dev/README.md).
The manual workbench retains editable inputs and reports requests. Automated
runners own assertions. Shareable documents contain bounded public simulation
inputs; private controller identities remain server-owned.

## Physical checkpoints

Choose only affected routes, devices and scenarios. Procedures and brief outcomes
live in [physical-checkpoints/](physical-checkpoints/README.md); keep detailed
inventories, logs and completed result templates under ignored `.local/physical-testing/`.

Set `FLOAT_VIEW_PHYSICAL_REFLOAT_VERSION=1.3.0` for selectable-telemetry controller
scenarios; legacy and standalone-BMS scenarios retain their own identities.
If mobile background location cannot acquire a fix promptly, an explicit deferral is:

```sh
FLOAT_VIEW_PHYSICAL_SCENARIOS=background FLOAT_VIEW_DEFER_PHYSICAL_LOCATION=1 npm run physical -- ios <fixture-port> <device-id>
```

This leaves authorization/fix acquisition for manual verification while still
checking lifecycle, BLE and persistence. Without that explicit deferral, missing
background observations are incomplete coverage.

For control/configuration checks, use fixture-safe, non-actuating inputs. Confirm
no motor/remote/Handtest actuation occurred. Capture full current/default settings,
change one safe field, verify complete readback, then restore and verify the entire
original configuration. Failed restoration fails the run. Use the
[configuration template](physical-checkpoints/refloat-configuration-template.md).
Shutdown checks establish transmission acceptance, not observed power-off, and
must not retry. The fixture must return to RESET/READY on cleanup.

For BMS changes, select affected direct-controller/CAN-BMS, Express/CAN-BMS or
standalone-BMS routes. Record unavailable hardware rather than replacing it with
software assertions. Firmware identities and byte layouts live in source-derived
fixtures and decoder tests; see the [compatibility audit procedure](../backends/README.md#auditing-another-vbms-wire-version).

The macOS physical ride scenario opens a native Save panel in a disposable bundle:
inspect/dismiss it and press Enter within its bounded wait. Android checks the
destination picker; iOS uses the lifecycle UI runner for its share sheet.

## Focused scenarios

| Area                             | Command from `conformance/`                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Fault latch and history over BLE | `FLOAT_VIEW_PHYSICAL_SCENARIOS=fault-direct,fault-can npm run physical -- macos <fixture-port>`        |
| Beta2 IMU timeout over BLE       | `FLOAT_VIEW_PHYSICAL_SCENARIOS=imu-timeout-beta2 npm run physical -- macos <fixture-port>`             |
| Beta2 software contract          | `FLOAT_VIEW_FIXTURE_REFLOAT=1.3.1-beta2 FLOAT_VIEW_CONFORMANCE_SCENARIOS=refloat-beta2 npm run direct` |
| Beta3 software contract          | `FLOAT_VIEW_FIXTURE_REFLOAT=1.3.1-beta3 FLOAT_VIEW_CONFORMANCE_SCENARIOS=refloat-beta3 npm run direct` |
| Stable 1.2.4 software contract   | `FLOAT_VIEW_FIXTURE_REFLOAT=1.2.4 FLOAT_VIEW_CONFORMANCE_SCENARIOS=refloat-stable npm run direct`      |
| Stable 1.3.1 software contract   | `FLOAT_VIEW_FIXTURE_REFLOAT=1.3.1 FLOAT_VIEW_CONFORMANCE_SCENARIOS=refloat-stable npm run direct`      |
| Stable 1.3.2 software contract   | `FLOAT_VIEW_FIXTURE_REFLOAT=1.3.2 FLOAT_VIEW_CONFORMANCE_SCENARIOS=refloat-stable npm run direct`      |
| Board session export contract    | `FLOAT_VIEW_CONFORMANCE_SCENARIOS=board-export npm run direct`                                         |
| Auto-connect software contract   | `FLOAT_VIEW_CONFORMANCE_SCENARIOS=auto-connect npm run direct`                                         |
| Auto-connect over BLE            | `FLOAT_VIEW_PHYSICAL_SCENARIOS=auto-connect npm run physical -- android <fixture-port> <adb-serial>`   |
| Announcement settings contract   | `FLOAT_VIEW_CONFORMANCE_SCENARIOS=announcements npm run direct`                                        |
| Automatic speech effects         | `node --strip-types --test test/announcements.test.ts`                                                 |

Use equivalent supported native/software targets where applicable. Fault scenarios
inject source-derived responses; they do not induce failures on a real board.
Auto-connect physical scenarios reject configuration/control/shutdown mutations;
macOS activation and first-use permission prompts need separate observations.
Speech effects and native-driver replay establish software behavior, not audible
output or locked-device routing. Native replay commands are in the
[development guide](../docs/development.md#verification).

## Temporal battery verification

[fixtures/battery-temporal.json](fixtures/battery-temporal.json) contains shared,
independently calculated oracles for Rust and mock tests. The tests own arithmetic,
tolerances and edge-case coverage; synthetic stability/accounting does not establish
measured absolute SOC accuracy or empirical tuning against real ride traces.

`npm run measure` writes synthetic performance results to ignored
`.local/physical-testing/software-measurements.json` by default. Pass an explicit
local output filename to retain a separate run.
