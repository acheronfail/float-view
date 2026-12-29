# Spec Delta

## ADDED Requirements

### Requirement: Windows native window

The default Windows launch SHALL present the shared frontend in a resizable, DPI-aware native WebView2 window with app icon, saved theme and native file presentation. It SHALL admit only its current authenticated loopback page, deny browser device permissions and route safe, user-activated external web links to the default browser. Browser development and conformance SHALL retain an explicit console route.

#### Scenario: Window load and recovery

- **WHEN** the user resizes or reloads the window, or retries a failed WebView
- **THEN** the window displays the same backend state and preserves any active recording
- **AND** a missing runtime or startup failure is visible and actionable

#### Scenario: External navigation

- **WHEN** content requests a new window, permission or navigation outside the app
- **THEN** the WebView refuses it and only an intentional external web link may open outside the app

#### Scenario: Save a file

- **WHEN** the user saves or cancels a presented export
- **THEN** the host releases the staged file after presentation and any copy complete
- **AND** cancellation leaves existing files untouched

### Requirement: Windows native location

Windows SHALL report location access separately from Bluetooth. Only a foreground user request may prompt for access. The host SHALL collect positions only for active shared capture requests, preserve available timing and measurement accuracy, and stop delivery on cancellation, replacement, access loss or shutdown. Missing providers SHALL NOT prevent Bluetooth or recording.

#### Scenario: Permission recovery

- **WHEN** access is denied or services are disabled
- **THEN** the app reflects the limitation and offers available system recovery without changing privacy settings itself

#### Scenario: Recording location

- **WHEN** authorized Windows location delivers a fix while recording with the window open or closed
- **THEN** the shared service receives the fix for the active capture only
- **AND** unavailable measurements and manually configured default positions are excluded from ride samples

### Requirement: Windows ride notifications and speech

Windows SHALL present enabled ride alerts and separately update and remove battery and temperature warnings through the native notification service. Windows SHALL report installed speech voices, prefer the system English voice, fall back to an installed offline English voice and honor volume, and report completion, cancellation or failure for shared speech requests. Missing, blocked or unavailable services SHALL leave BLE and recording operational.

#### Scenario: Independent desktop warnings

- **WHEN** both warnings are active and one changes or clears
- **THEN** the other warning remains independent and stale warnings are removed on disconnect or Quit

#### Scenario: Voice preview and cancellation

- **WHEN** the user previews a voice or the service replaces or cancels an announcement
- **THEN** only the current utterance can complete the active request and failure releases its resources

### Requirement: Windows background recording and system tray

Windows SHALL keep one desktop owner per user session, show connection or recording status and provide Open and Quit. Closing the window SHALL release the WebView while the process continues Bluetooth, recording and enabled native services. A recording SHALL request idle sleep prevention without preventing display sleep. Stopping recording or quitting SHALL release that request.

#### Scenario: Reopen or relaunch

- **WHEN** the user closes the window during a ride and opens the app again
- **THEN** the original recording has continued and a single window reconnects to the same backend with fresh launch credentials

#### Scenario: Exit and unavailable tray

- **WHEN** the user quits or the shell loses the tray
- **THEN** Quit releases application resources and a tray failure cannot leave an inaccessible process
