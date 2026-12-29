# Build and run Float View

Run commands from the repository root. [just](https://just.systems/) is the command
runner: `just` (or `just --list`) lists the recipes in [justfile](justfile).

Adding a battery pack? Follow the [preset guide](backends/core/product-store/BATTERY_PRESETS.md#add-a-pack).
You can contribute a pack without setting up a native build.

## Setup

Install Node.js 24 (with npm), `just`, and Rust via `rustup`. Native builds use
the version pinned in [rust-toolchain.toml](rust-toolchain.toml).

```sh
npm --prefix frontend ci
npm --prefix conformance ci
cargo fetch --locked --manifest-path backends/core/Cargo.toml
```

Native Rust builds run offline, so fetch dependencies before your first build
and after Rust dependency changes. Install the tools for your platform:

- **Linux** uses BlueZ 5 and libdbus. The native window needs GTK 3.24 and
  WebKitGTK 4.1 (WebKit 2.40 or newer, libsoup 3). On Debian/Ubuntu install
  `build-essential pkg-config libdbus-1-dev bluez libgtk-3-dev libwebkit2gtk-4.1-dev`.
  The last two packages are optional for browser development and fixture tests.
  Enable a BLE adapter and run as your desktop user with access to the system bus.
- **macOS / iOS:** a Mac with Xcode 26+ and its command-line tools selected.
  For iOS, install the simulator runtime in Xcode and add the Rust target:
  `rustup target add aarch64-apple-ios` for a phone,
  `aarch64-apple-ios-sim` for an Apple Silicon simulator, or `x86_64-apple-ios`
  for an Intel simulator. See the [Apple guide](backends/apple/README.md) for signing.
- **Android:** JDK 17 or 21, the Android SDK/NDK and Rust Android targets.
  Follow [Android SDK setup](backends/android/README.md#local-sdk-and-verification)
  and put SDK `platform-tools` on `PATH` for `adb`.

`just setup` is the full contributor setup: it also installs Playwright browsers
and ESP32 firmware dependencies and clones upstream sources into `vendor/`.
It requires PlatformIO (`pio`); the smaller setup above is enough to get started.

## Build and run

Each `just run` command builds the frontend and native app before launching it.
Replace the example IDs below with those shown by `just list`.

```sh
just run linux
just run macos

just list ios
just run ios SIMULATOR_ID
APPLE_TEAM_ID=YOUR_TEAM_ID just run ios DEVICE_ID

just list android
just run android DEVICE_SERIAL
```

On Linux, `just run linux` opens or reopens the native window. With a session
bus, closing it (Ctrl+W) keeps the backend running. Use **Quit** or Ctrl+Q to
stop it. Desktops with a StatusNotifierItem tray also offer Open and Quit there.
Without session activation, closing the window exits. During recording the app
requests suspend inhibition while allowing screen lock. Desktop policy can
deny this request.

Use `just dev linux` for browser hot reload. Both commands use
`$XDG_DATA_HOME/float-view` (default `~/.local/share/float-view`). Run one at
a time. The native build uses the desktop Save dialog and sends enabled ride
alerts to the session notification service.

Both Linux modes support optional offline announcements through Speech Dispatcher.
On Debian/Ubuntu install `speech-dispatcher` and `speech-dispatcher-espeak-ng`.
Use `spd-say -O` to check modules and `spd-say -L` to check voices. Float View
uses a local Unix socket and looks for an English voice in eSpeak NG, eSpeak,
RHVoice or Flite. Return to the app after installing a voice and use
**Test combined** in announcement settings.

Optional Linux route recording needs the [XDG Location portal](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Location.html),
GeoClue and a desktop authorization agent. On Debian/Ubuntu install
`geoclue-2.0` and the portal backend for your desktop. Sign out and back in
after installing the agent so it starts with the session. Enable location
services in desktop privacy settings. Some KDE installations use
`gsettings get org.gnome.system.location enabled` for the portal switch.
Changing it affects other apps too.

In Float View, use Settings → Permissions to request access for the current
process. Enabling route recording also requests access when available.
[Linux desktop checks](docs/development.md#linux-desktop-checks) cover the
optional live provider test.

Apple and Android runs stay attached to app logs by default. Add `--detach`
to return to the terminal without streaming logs.

```sh
just run macos --detach
just run ios DEVICE_ID --detach
just run android --detach
```

The flag can appear before or after the target ID. Build and install output still
appears when detached.

For an iPhone, sign into Xcode Settings → Accounts, enable Developer Mode on the
phone and trust the Mac. `APPLE_TEAM_ID` selects your signing team without editing
the project; you can also export it in your shell. See the
[Apple signing notes](backends/apple/README.md) for details.

`just run ios` without an ID only builds for the simulator; it does not launch.
`just run android` can omit the serial when only one device or emulator is connected.
Start simulators/emulators through Xcode or Android Studio before selecting them.

On a Mac, run `just ipa` to create an [unsigned IPA](backends/apple/README.md#unsigned-ios-ipa)
in the current directory. Follow the [iOS installation instructions](README.md#ios)
to install it. `just build` builds only the shared frontend and copies it into
the Apple resources.

## Package Linux downloads

On x86-64 Linux, install Docker Engine, curl, Node.js 24 and the pinned Rust
toolchain. From the repository root run the following.

```sh
npm --prefix frontend ci
backends/linux/package.sh
```

The script derives a local nightly version from Git, builds the frontend and
writes both downloads to `.local/linux/packages/`. The Debian 12 container
builds offline after fetching dependencies. CI supplies the release identity
and verified frontend. Neither build requires a store account.
See [release selection](docs/releases.md#skip-individual-platforms).

## Develop with live reload

```sh
just dev                         # Browser UI with mock data
just dev linux                   # Browser UI with the Linux BlueZ backend
just dev macos                   # Browser UI with the native macOS backend
```

Open `http://127.0.0.1:11002` if the browser does not open automatically.
`just dev ios SIMULATOR_ID` and `just dev android DEVICE_SERIAL` use mobile backends.
Use `just run` to try the app in its native window or WebView.

## Verification

Pull requests to `master` build and test the frontend and shared Rust backend on GitHub.
For external forks, a maintainer reviews the changes and [approves the workflow run](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/approve-runs-from-forks).
Signing and publishing stay in the release workflow.

Run checks for what you changed, such as `just test frontend`, `just test core`,
`just test apple` or `just test android`. `just verify` runs the comprehensive
software checks and requires both Apple and Android tooling.
See the [development reference](docs/development.md#verification) for focused tests,
browser build prerequisites and physical checkpoints.

For more detail, see [repository layout and development tools](docs/development.md),
[release tooling](docs/releases.md) and [licensing](docs/licensing.md).
Project-owned contributions use AGPL-3.0-or-later.
