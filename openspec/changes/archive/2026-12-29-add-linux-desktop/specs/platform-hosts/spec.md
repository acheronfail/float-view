## ADDED Requirements

### Requirement: Linux native window

The normal Linux launch SHALL show the shared frontend in a resizable native window. The WebView SHALL use the process-owned loopback endpoint, restrict navigation to the app page and hand user-activated external web links to the default browser. WebView failure SHALL allow recovery without replacing the service. Closing the application SHALL stop the backend cleanly.

#### Scenario: Launch and reload

- **WHEN** the user launches Float View on a supported Linux desktop and reloads the frontend
- **THEN** the window displays the saved appearance and reconnects to the same process without launching a separate browser

#### Scenario: File presentation

- **WHEN** an export is prepared in the native window
- **THEN** the desktop offers a save destination and retains the staged file until cancellation or completion

#### Scenario: Browser workflows

- **WHEN** a developer runs Linux hot reload or a headless fixture check
- **THEN** the existing browser path remains available without a native window

### Requirement: Linux desktop capabilities

The Linux desktop SHALL present enabled automatic ride notifications through the desktop service, with separately replaceable and removable battery and temperature warnings. Missing desktop services SHALL leave BLE and recording operational. The WebView SHALL NOT request the user's location or notification access.

#### Scenario: Warning recovery

- **WHEN** a warning clears or the ride disconnects
- **THEN** the host withdraws the affected warning without closing unrelated desktop notifications

#### Scenario: Missing location provider

- **WHEN** native positioning is unavailable
- **THEN** location remains unavailable without requesting browser coordinates or blocking board logging
