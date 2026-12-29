# Float View

Float View is open source under [AGPL-3.0-or-later](LICENSE).
Buying the app through an app store supports ongoing development and helps cover
developer memberships and distribution fees. You can also install through the
alternative routes below or [build it yourself](CONTRIBUTING.md).

[Privacy policy](PRIVACY.md) · [Support](https://github.com/acheronfail/float-view/issues)

- 📡 Connect to your VESC board over Bluetooth.
- 📊 Watch live telemetry.
- 🔊 Configurable speed and load announcements.
- 🛞 Record and review rides, including firmware and connection history.
- 🎛️ Configure Refloat, and swap easily between saved tunes.
- 💻 Available on macOS, Linux, Android, and iOS.

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <strong>Live dashboard</strong><br>
      <a href="docs/screenshots/live.png"><img src="docs/screenshots/live.png" width="240" alt="Live telemetry with BMS temperatures and location recording enabled"></a>
    </td>
    <td align="center" valign="top" width="33%">
      <strong>Live charts</strong><br>
      <a href="docs/screenshots/live-charts.png"><img src="docs/screenshots/live-charts.png" width="240" alt="Recorded telemetry replayed in live charts"></a>
    </td>
    <td align="center" valign="top" width="33%">
      <strong>Battery management</strong><br>
      <a href="docs/screenshots/bms.png"><img src="docs/screenshots/bms.png" width="240" alt="Supported BMS with pack readings and cell voltages"></a>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <strong>Ride history</strong><br>
      <a href="docs/screenshots/session.png"><img src="docs/screenshots/session.png" width="240" alt="Voltage and current charts from a recorded ride"></a>
    </td>
    <td align="center" valign="top" width="33%">
      <strong>Board configuration</strong><br>
      <a href="docs/screenshots/board-configuration.png"><img src="docs/screenshots/board-configuration.png" width="240" alt="Motor and battery configuration"></a>
    </td>
    <td align="center" valign="top" width="33%">
      <strong>Saved tunes</strong><br>
      <a href="docs/screenshots/tunes.png"><img src="docs/screenshots/tunes.png" width="240" alt="Two saved Refloat tunes with the active preset selected"></a>
    </td>
  </tr>
</table>

## How to install

Choose your platform below. Alternative builds are available on the
[releases page](https://github.com/acheronfail/float-view/releases).

### iOS

<a href="https://apps.apple.com/app/id6823768488"><img src="https://developer.apple.com/assets/elements/badges/download-on-the-app-store.svg" alt="Download Float View on the App Store" height="48"></a>

Alternatively, download the unsigned `.ipa` from the
[releases page](https://github.com/acheronfail/float-view/releases) and
follow the [ipa-loader](https://github.com/acheronfail/ipa-loader/) instructions
to sign and install it. If you need to remove an existing installation, export
your recordings first. Uninstalling can erase them.

### Android

<a href="https://play.google.com/store/apps/details?id=fail.acheron.floatview"><img src="https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png" alt="Get Float View on Google Play" height="48"></a>

Alternatively, download the `.apk` from the
[releases page](https://github.com/acheronfail/float-view/releases),
open it on your phone, and tap **Install**.
Allow installation from this source if Android asks.

### macOS

Requires macOS 14 or later. Supports Apple Silicon and Intel.

<a href="https://apps.apple.com/app/id6823913513"><img src="https://developer.apple.com/app-store/marketing/guidelines/images/badge-download-on-the-mac-app-store.svg" alt="Download Float View Desktop on the Mac App Store" height="48"></a>

Alternatively, download the macOS `.zip` from the
[releases page](https://github.com/acheronfail/float-view/releases), extract
it, and move `Float View Desktop.app` to Applications.

### Linux

Download an x86-64 package from the
[releases page](https://github.com/acheronfail/float-view/releases).

- **Flatpak (recommended)** — Open the `.flatpak` file in your software manager and click **Install**.
- **AppImage (portable)** — Right-click the `.AppImage` file, open **Properties → Permissions**,
  allow it to run as a program, then double-click it.

<details>
<summary>Installation troubleshooting, updates and switching formats</summary>

**Installing from a terminal** — In your download folder, replace `VERSION` with
the version in the filename. Run the commands for your chosen package.

**Flatpak** — Allow installation of the GNOME 50 runtime if prompted.
Float View will appear in your application menu.

```sh
flatpak install --user ./FloatView-VERSION-linux-x86_64.flatpak
flatpak run fail.acheron.floatview
```

**AppImage** — If the file won't open, check that your system has glibc 2.36 or
later, GLib, GdkPixbuf, Bubblewrap and xdg-dbus-proxy. If FUSE is unavailable,
add `--appimage-extract-and-run` to the second command.

```sh
chmod +x FloatView-VERSION-linux-x86_64.AppImage
./FloatView-VERSION-linux-x86_64.AppImage
```

**Bluetooth, speech and location** — Both packages use BlueZ for Bluetooth.
See the [Linux setup notes](CONTRIBUTING.md#build-and-run) for optional speech
and location services.

**Updates** — Quit Float View, then install the new Flatpak or replace the AppImage.

**Switching formats** — Flatpak and AppImage store data separately. Export your
recordings before switching, then quit Float View and open the other package.

</details>

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and verification instructions.

## Licence and credits

Copyright © 2025 acheronfail. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
The rider artwork is adapted from [“onewheel” by Luis Prado, Noun Project](https://thenounproject.com/icon/onewheel-4260841/),
under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
Third-party software and artwork retain their own terms; see
[third-party notices](THIRD_PARTY_NOTICES.txt) and [licensing details](docs/licensing.md).
Licences and notices are also available offline in the app's Settings.
