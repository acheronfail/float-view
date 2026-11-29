# Application Appearance Specification

## Purpose

Define the global appearance preference and consistent frontend theme resolution across native hosts and disposable WebViews.

## Requirements

### Requirement: Persisted appearance preference

Global settings SHALL contain a `themePreference` with exactly `system`, `light`, or `dark` as valid values. Its default SHALL be `system`, and updates SHALL use the same revision-checked, native-owned persistence semantics as other settings.

#### Scenario: Default appearance

- **WHEN** no valid persisted appearance preference exists
- **THEN** authoritative settings expose `themePreference` as `system`

#### Scenario: Explicit appearance update

- **WHEN** the frontend updates the preference to `light` or `dark` at the current settings revision
- **THEN** subsequent authoritative state and WebView recreation preserve that explicit preference

#### Scenario: Invalid appearance update

- **WHEN** a settings patch contains an appearance preference outside the three valid values
- **THEN** the backend rejects the patch and leaves persisted settings unchanged

### Requirement: Effective theme resolution

The frontend SHALL resolve `light` and `dark` preferences directly and SHALL resolve `system` from the host's current `prefers-color-scheme` result. It SHALL apply the effective theme to application surfaces, controls, browser color-scheme integration, and host theme color without platform-specific branches.

#### Scenario: Explicit theme

- **WHEN** the authoritative preference is `light` or `dark`
- **THEN** the frontend uses that theme regardless of the current system preference

#### Scenario: System theme

- **WHEN** the authoritative preference is `system`
- **THEN** the frontend uses the system's current light or dark preference

#### Scenario: System preference changes

- **WHEN** the system color preference changes while `system` is selected
- **THEN** the effective application theme updates without a backend settings mutation

#### Scenario: Explicit preference ignores system changes

- **WHEN** the system color preference changes while `light` or `dark` is selected
- **THEN** the effective application theme remains unchanged

### Requirement: Stable initial appearance

Before ordinary application content is presented, the frontend SHALL apply the best locally available effective theme and SHALL reconcile it with authoritative settings after the backend connects. Local presentation state MUST NOT override a different authoritative preference.

#### Scenario: First launch

- **WHEN** no local appearance hint or persisted setting is available
- **THEN** the first rendered theme follows the system preference

#### Scenario: Recreated frontend

- **WHEN** a disposable WebView is recreated with a locally cached appearance hint
- **THEN** the frontend applies the hint for initial presentation and then reconciles to the native-owned setting

#### Scenario: Stale local hint

- **WHEN** the local hint differs from the setting returned by `state.get`
- **THEN** the frontend applies the authoritative preference and refreshes the hint

#### Scenario: Appearance hint is unavailable or invalid

- **WHEN** local appearance storage is inaccessible, empty, or contains an invalid preference
- **THEN** early frontend presentation follows system appearance and application startup continues

#### Scenario: Application assets are delayed

- **WHEN** application styles or modules have not yet loaded
- **THEN** the document canvas already uses the best locally available effective theme without waiting for hydration or backend connectivity

### Requirement: Independent unit selectors

Settings SHALL provide a Units category with independent Metric and Imperial selectors for speed, distance, elevation, and temperature. Choices SHALL use authoritative, revision-checked settings.

#### Scenario: Select mixed units

- **WHEN** a rider selects Imperial for speed and leaves the other selectors on Metric
- **THEN** only the speed selector changes and the choices survive frontend recreation

#### Scenario: Failed settings update

- **WHEN** the backend rejects a choice
- **THEN** the selectors reflect authoritative values and the page shows the update error

### Requirement: Consistent measurement presentation

Each preference SHALL apply to its measurement in live and recorded views, dashboard ranges, announcements, and native ride summaries where applicable. Units SHALL be km/h or mph for speed, km or mi (m or ft for short distances), m or ft for elevation, and °C or °F for temperature. Voltage, current, duty percentage, sample counts, time, and eRPM SHALL be independent of unit choices. Presentation SHALL preserve canonical backend, stored, series, sample-window, event-page, and export values.

#### Scenario: Metric live and session views

- **WHEN** all four preferences are Metric
- **THEN** live and session measurements use their corresponding metric values and labels

#### Scenario: Imperial live and session views

- **WHEN** all four preferences are Imperial
- **THEN** live and session measurements use their corresponding imperial values and labels

#### Scenario: Preference changes

- **WHEN** an authoritative unit preference changes while a measurement view is rendered
- **THEN** the corresponding values and labels update without mutating or refetching the underlying measurements
- **AND** other measurements retain their own settings

#### Scenario: Native presentation

- **WHEN** speed announcements or native ride summaries display measurements
- **THEN** they use the respective speed, distance, and temperature choices

#### Scenario: Export under imperial presentation

- **WHEN** the user exports a session while imperial presentation is selected
- **THEN** native export semantics and canonical stored values remain unchanged

### Requirement: Continuous startup appearance

Across iOS, macOS and Android, app-controlled launch surfaces, native backgrounds and the initial web canvas SHALL use the application palette for the best theme available at that stage. The transition SHALL NOT introduce an intermediate default-colored surface or transient loading message. OS-owned launch presentation before application preferences are available SHALL follow system appearance; a later deliberate transition to a saved or authoritative preference SHALL be distinguished from an unintended flash.

#### Scenario: Matching system and application appearance

- **WHEN** the application launches with system appearance or a matching explicit preference
- **THEN** its launch, native and web backgrounds remain visually continuous until application content is rendered

#### Scenario: Saved preference differs from system appearance

- **WHEN** the OS launches the application in one appearance and the saved app preference is the opposite
- **THEN** application surfaces adopt that preference when it becomes available without oscillating through unrelated default colors

#### Scenario: Return to system appearance

- **WHEN** the user changes an explicit app preference back to system after the OS appearance has changed
- **THEN** both native and web presentation follow the current OS appearance, including after window or frontend recreation

### Requirement: Dashboard appearance toggle

Live box choices SHALL offer Light / dark mode. Activating it SHALL persist the opposite effective theme as an explicit light or dark preference through existing revision-checked settings. System appearance SHALL remain selectable in Settings. Pending or unavailable writes SHALL block duplicate activation; failed writes SHALL retain authoritative appearance and show an error.

#### Scenario: Toggle from system or explicit appearance

- **WHEN** the rider activates the toggle by primary tap or keyboard/assistive click
- **THEN** exactly one settings update selects the opposite currently effective theme and survives frontend recreation

#### Scenario: Configure without changing appearance

- **WHEN** the rider selects the box content, holds to configure, scrolls, cancels a pointer or uses a non-primary pointer
- **THEN** no appearance update occurs
