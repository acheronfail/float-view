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
- **Windows x64** uses the MSVC Rust toolchain, Visual Studio Build Tools with
  Desktop development with C++, a Windows SDK and the [WebView2 Runtime](docs/windows.md#webview2).
  Add Git Bash to use the shell recipes. See [Windows desktop](#windows-desktop)
  for PowerShell commands and Linux cross-compilation.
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
just run windows
just run macos

just list ios
just run ios SIMULATOR_ID
APPLE_TEAM_ID=YOUR_TEAM_ID just run ios DEVICE_ID

just list android
just run android DEVICE_SERIAL
```

On Linux, `just run linux` opens or reopens the native window. Use `just dev linux`
for browser hot reload. Both commands share the [AppImage data folder](docs/linux.md#switching-formats).
Run one at a time. Use the native build to test the desktop Save dialog and
notifications. Press **Ctrl+Q** to quit before restarting it.

See the [Linux guide](docs/linux.md) for Bluetooth, speech, location and
background recording. The [Linux desktop checks](docs/development.md#linux-desktop-checks)
cover native integration and optional live tests.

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

## Windows desktop

After [setup](#setup), use `just run windows` in Git Bash or run these commands
in PowerShell. The executable embeds `frontend/build/index.html`. Rebuild both
after frontend changes.

```powershell
npm --prefix frontend run build
cargo run --manifest-path backends/core/Cargo.toml --locked --offline -p float-view-windows
```

For browser development, use `just dev windows` or
`node --strip-types conformance/src/dev.ts windows`. To serve the embedded build
in a browser, append `-- --browser` to the Cargo command and open the printed
loopback URL. Use Ctrl+C to stop the browser host. Quit the desktop app before
switching modes because they share [local data](docs/windows.md#updates-and-data).
In Vite, press `q` then Enter to stop both processes.

Use [Windows checks](conformance/README.md#windows-checks) for WinRT Bluetooth
and [desktop checks](docs/development.md#windows-desktop-checks) for native services.

To cross-build on Linux, install the x64 MinGW-w64 GCC toolchain
(`gcc-mingw-w64-x86-64` on Debian or Ubuntu) and run the following from the root.

```sh
rustup target add x86_64-pc-windows-gnu
npm --prefix frontend run build
cargo build --manifest-path backends/core/Cargo.toml --locked --offline --release \
  --target x86_64-pc-windows-gnu -p float-view-windows
```

Copy the executable, loader and notification icon together. The MSVC release
build links the loader statically.

```sh
out=backends/core/target/x86_64-pc-windows-gnu/release
mkdir -p .local/windows/gnu
cp "$out/float-view-windows.exe" "$out"/build/webview2-com-sys-*/out/x64/WebView2Loader.dll \
  backends/core/windows-host/FloatView.png .local/windows/gnu/
```

## Package Windows downloads

On x64 Windows, complete [setup](#setup) and install [NSIS 3](https://nsis.sourceforge.io/Download).
For a portable compiler set `$env:MAKENSIS` to the absolute path to `Bin\makensis.exe`.
Run the following from the repository root.

```powershell
node --strip-types backends/windows/package.ts
```

The command derives a local nightly version from Git, builds the shared UI and
MSVC app, verifies the portable launch and writes both unsigned downloads to
`.local/windows/packages/`. CI passes the release version, build number and
verified HTML. Use `--test-install` only on a disposable account without an
existing installation. It installs, compares and uninstalls the package.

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
just dev windows                 # Browser UI with the Windows WinRT backend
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
