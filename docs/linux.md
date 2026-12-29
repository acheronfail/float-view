# Float View on Linux

Choose one x86-64 download from [GitHub Releases](https://github.com/acheronfail/float-view/releases).
**Flatpak** adds Float View to your application menu. **AppImage** is a single
file you can move between folders.

Already using Float View? See [Updating](#updating) or
[Switching formats](#switching-formats) to keep your rides.

## Installation

If you prefer a terminal, run the commands in the folder containing the file.
Replace `VERSION` with the version in the filename, including the leading `v`.

### Flatpak

Open the `.flatpak` file in a software manager that supports Flatpak and click
**Install**. Allow installation of the GNOME 50 runtime if prompted. Launch
Float View from your application menu.

```sh
flatpak install --user ./FloatView-VERSION-linux-x86_64.flatpak
flatpak run fail.acheron.floatview
```

### AppImage

Move the `.AppImage` file where you want to keep it. Right-click it, open
**Properties → Permissions**, allow it to run as a program, then double-click it.

```sh
chmod +x FloatView-VERSION-linux-x86_64.AppImage
./FloatView-VERSION-linux-x86_64.AppImage
```

If you see a FUSE error, run the AppImage without mounting it.

```sh
./FloatView-VERSION-linux-x86_64.AppImage --appimage-extract-and-run
```

The AppImage includes GTK and WebKitGTK. It uses the desktop's GLib, GdkPixbuf,
Bubblewrap and xdg-dbus-proxy. Use a distribution with glibc 2.36 or later.

## Bluetooth

Both packages use BlueZ 5. Enable Bluetooth in your desktop settings and make
sure your adapter supports Bluetooth Low Energy (BLE). Turn on your board,
then select it on the **Connect** screen. You can connect and record ride
readings without enabling speech or location.

## Ride alerts

Float View uses Speech Dispatcher and a local English voice from eSpeak NG,
eSpeak, RHVoice or Flite. On Debian or Ubuntu, install `speech-dispatcher`
and `speech-dispatcher-espeak-ng` on the host, even if you use Flatpak.

1. Run `spd-say -O` to list speech modules and `spd-say -L` to list voices.
2. Return to **Settings → Ride alerts** and enable **Spoken alerts**.
3. Select **Test combined** to check playback.

For desktop notifications, enable **Notifications** in **Ride alerts** and
allow Float View notifications in your desktop settings.

## Route recording

1. Check that your desktop has the [XDG Location portal](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Location.html),
   GeoClue and a location authorization agent. On Debian or Ubuntu, install
   `geoclue-2.0` and the portal backend for your desktop. Sign out and back in
   after installing the agent.
2. Enable location services in your desktop's privacy settings. This switch
   affects other applications too.
3. In Float View, open **Settings → Ride recording** and enable **Record ride location**.
   Allow access when prompted. You can also request access for the current
   session under **Settings → Connection & permissions**.

On KDE systems that use the GNOME location switch, check its state with
`gsettings get org.gnome.system.location enabled`.

## Background recording

Close the window with **Ctrl+W** to keep recording. Launch Float View again
to reopen the same ride. On desktops with a compatible system tray, the
Float View icon shows connection and recording status and offers **Open Float View**
and **Quit Float View**. Without a desktop session bus, closing the window
quits the app.

During a recording, Float View asks the desktop to prevent suspend. The screen
can still lock, and desktop power settings may override the request.
To stop the app completely, select **Quit** or press **Ctrl+Q**.

## Updating

Quit Float View, then install the new `.flatpak` or replace the `.AppImage`.
Updating within the same format keeps your rides and settings.

## Switching formats

Flatpak and AppImage store data separately. To move your rides and settings
between them, use a backup.

1. In the old app, disconnect from the board and end any paused ride.
2. Open **Settings → Data & backups → Create backup**. Save the ZIP somewhere
   you can open from either app. It includes any recorded locations.
3. Quit the old app and open the new one.
4. Under **Settings → Data & backups**, choose **Restore backup…** and select
   the ZIP. Select **Also restore preferences** if you want your settings too.
5. Check that your rides are present before removing the old app. Reconnect
   your board and set up auto-connect again if needed.

The default data folders are `~/.var/app/fail.acheron.floatview/data/float-view`
for Flatpak and `~/.local/share/float-view` for AppImage. The AppImage uses
`$XDG_DATA_HOME/float-view` if you set a custom data folder.

## Troubleshooting

| Symptom                                                  | What to try                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| The software manager won't open the Flatpak              | Install Flatpak and use the [terminal commands](#flatpak).                                 |
| The AppImage reports a FUSE error                        | Use the [extract-and-run command](#appimage).                                              |
| The AppImage reports a missing library or sandbox helper | Check the [AppImage requirements](#appimage) or use Flatpak.                               |
| No boards appear                                         | Check that BlueZ is running and [Bluetooth](#bluetooth) is enabled.                        |
| Spoken alerts are silent                                 | Check the [installed voices](#ride-alerts) and the announcement volume in **Ride alerts**. |
| Location is disabled on KDE                              | Check the [location switch and desktop services](#route-recording).                        |
