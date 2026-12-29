## ADDED Requirements

### Requirement: Linux desktop background operation

The native Linux app SHALL keep one backend per desktop session independently of its window. Closing the window SHALL release the WebView and preserve ongoing connection, recording, location and announcement work under shared lifecycle policy. Launching again SHALL present one window for the same backend. Explicit Quit SHALL shut down cleanly even without a tray.

#### Scenario: Close during a ride

- **WHEN** the window closes during a saved ride and the board continues reporting
- **THEN** recording continues without an attached frontend
- **AND** reopening shows the same active session with more samples

#### Scenario: Desktop controls

- **WHEN** a supported tray becomes available
- **THEN** it provides Open, connection and recording status and Quit
- **AND** removing the tray leaves launcher activation and in-window Quit available

#### Scenario: No activation service

- **WHEN** desktop activation cannot reach a running instance
- **THEN** closing the last window exits cleanly instead of leaving an inaccessible application

### Requirement: Linux recording suspend inhibitor

The native Linux app SHALL request suspend inhibition only while recording, including while the window is closed. It SHALL allow screen idle and lock, release the request when recording stops or the application quits and continue operating if the request fails.

#### Scenario: Recording transitions

- **WHEN** an active recording ends while a request is pending or held
- **THEN** the app releases the request, including any late result, without keeping the computer awake for an idle connection

#### Scenario: Power management unavailable

- **WHEN** the desktop denies inhibition or lacks a compatible power service
- **THEN** recording and Bluetooth continue while the system is awake without retry loops or changes to power settings
