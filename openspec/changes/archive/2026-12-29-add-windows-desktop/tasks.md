# Tasks

## 1. Native window

- [x] 1.1 Embed the shared frontend in a scoped WebView2 window with native app identity, DPI, theme, guarded navigation, startup recovery and file presentation. Preserve the browser entry point.
- [x] 1.2 Verify desktop startup, resize, reload, storage, navigation and file presentation on Windows.

## 2. Desktop services

- [x] 2.1 Map Windows location access, changes, capture lifecycle and fixes to shared facts. Verify OS access and capture behavior, recording any provider limits.
- [x] 2.2 Deliver and independently retire Windows alerts. Verify notifications, settings and cleanup.
- [x] 2.3 Enumerate installed voices and implement preview, playback, volume, cancellation and failures. Verify Windows speech.

## 3. Desktop lifetime

- [x] 3.1 Keep a single owner with tray status, Open, Quit, close and relaunch. Protect active recording from idle sleep.
- [x] 3.2 Verify a real ESP32 recording with the window closed, same-session return, export, clean exit, reset and hardware restoration.

## 4. Distribution

- [x] 4.1 Package and validate the installer and portable ZIP on Windows, including relocation, install, upgrade and uninstall with data retention.
- [x] 4.2 Integrate GitHub selection, artifact verification and publication, test workflows locally and update installation and contributor guidance.
- [x] 4.3 Verify affected Rust and frontend consumers, conformance, licence notices, packaging, release tests, and strict specifications.

## Evidence

- Windows location prompt, denial, Settings recovery, granted access, subscription replacement and stop verified in the offline VM. With no sensor the provider reported no data. A temporary Windows default pin produced live callbacks and was correctly excluded. Cleared the pin and restored guest privacy settings. Conversion tests covered measured fixes. A moving GPS route was not available.
- The Windows 11 VM ran local GNU and MSVC builds. Opened and maximized the desktop window, changed theme, reloaded the shared UI in WebView2, checked navigation and browser permission denial, saved an app transfer with a readable manifest, cancelled a second save and quit. WebView2, Edge, browser restart and junction rejection tests passed.
- Windows Notification Center and native history verified independent battery and temperature tags, replacement, selective withdrawal, a concurrent ride event and group cleanup at shutdown. Toggling the app in Windows Settings changed the native availability result and was restored.
- The VM reported audio unavailable without a playback device. With a virtual output, the shared preview produced offline audio, muted correctly, attenuated a repeated phrase by 12 dB at 25% volume, rejected overlapping playback, and recovered from cancellation. Verified deadline interruption and the Windows Speech settings route. Linux speech tests passed against the shared worker.
- Two physical ESP32 runs in the MSVC desktop host each closed the window for ten seconds. Observed 83 and 76 telemetry requests while hidden, returned to the same recording with 69 and 59 additional committed samples and saved both CSV archives. The tray showed Recording. Windows reported system wake required only during recording and no display request. Verified tray Open, Quit, three relaunch cycles with new credentials, fixture reset, LED off and restoration of both USB devices and the original Linux radio state.
- The packaged MSVC desktop app sent 75 ESP32 telemetry requests while closed. The same recording gained 58 committed samples. Verified a manually named CSV archive, Quit, fixture reset and Linux radio restoration. The packaged browser host also passed identity, ride and unexpected disconnect.
- Installed two successive local test versions. Verified Start and desktop shortcuts, a running-app guard, upgrade, uninstall and preservation of app data and unrelated files. The moved ZIP ran from a Unicode path with no developer tools on PATH. Settings showed the release version and the bundled loader notice opened offline. Checked file equality across packages and both numeric and displayed versions at the maximum build number.
- Local GitHub release tests covered five-platform selection, forks, tags, retries, missing files and publication with simulated services. No remote run or publication.
- Repeated the desktop tests with both default and Unicode temporary paths. The packaged app rejected desktop test mode before opening storage. Rust workspace, Windows cross-build, native MSVC, Linux desktop, frontend, mock and direct conformance, dependency notices, ownership and strict spec checks passed.
