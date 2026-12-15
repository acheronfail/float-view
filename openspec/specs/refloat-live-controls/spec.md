# refloat-live-controls Specification

## Purpose

Define exact audited Refloat product controls, native safety and access gates, serialized mutation lifecycles, and authoritative live control state.

## Requirements

### Requirement: Exact audited Refloat control profiles

The backend and simulator SHALL select capabilities using the [Refloat compatibility policy](../vesc-device-connection/spec.md#requirement-stable-refloat-minor-compatibility) and use the exact payloads below and the audited stock UART Remote tilt input. Package enablement SHALL be a persistent configuration write. Command 35 SHALL remain a bounded alert read. Runtime tuning, recording, Handtest, combined Refloat Remote, RC-move and motor commands SHALL remain excluded.

#### Scenario: Independent control capabilities

- **WHEN** the selected profile specifies both legacy lighting and fatal clearing
- **THEN** the backend and simulator use legacy lighting payloads and retain fatal clearing independently

#### Scenario: Legacy lighting control

- **WHEN** LEDs or headlights are read or changed with the legacy lighting profile
- **THEN** the backend sends route-correct command 202 with a one-byte mask and one-byte flags and accepts only its bounded lighting-state response

#### Scenario: Stable lighting control

- **WHEN** LEDs or headlights are read or changed with the stable lighting profile
- **THEN** the backend sends route-correct command 20 with a four-byte mask and one-byte flags and accepts only its bounded lighting-state response

#### Scenario: Package enablement

- **WHEN** an eligible user requests the opposite Refloat package enabled state
- **THEN** the backend sends command 12 with the corresponding disabled value and completes only after later release-selected telemetry confirms the requested package state

#### Scenario: Flywheel transition

- **WHEN** an eligible user requests flywheel on or off
- **THEN** the backend sends command 22 with Refloat's audited default calibration parameters and footpad abort enabled, and completes only after later release-selected telemetry confirms the requested package mode

#### Scenario: Version-limited fatal clearing

- **WHEN** the selected profile supports fatal clearing and the package has a clearable fatal latch and no active firmware fault
- **THEN** the backend sends command 36 value 1 and completes only after later telemetry reports that the latch is clear

#### Scenario: Audited beta2 controls

- **WHEN** exact 1.3.1-beta2 is ready on a direct or CAN route
- **THEN** the existing stable package, flywheel, lighting, and fatal-clear profiles apply without a beta-specific command implementation

#### Scenario: Excluded mutation

- **WHEN** any caller or fixture peer attempts a Refloat command outside the exact product-control and read allowlists, excluding the existing bounded command-35 alert read
- **THEN** no unsupported command is sent or simulated, board state is unchanged, and one bounded diagnostic is recorded

### Requirement: Stock UART Remote tilt

Remote tilt SHALL use the VESC virtual joystick input on audited configurations with UART tilt enabled and both VESC Nunchuk motor output and Refloat remote move disabled. The backend SHALL verify the configuration and require fresh normal balancing telemetry for held input. The firmware SHALL remain responsible for UART input and expiry.

#### Scenario: Audited version-specific settings

- **WHEN** an exact audited Refloat release runs on VESC 6.02, 6.05, 6.06 or 7.00
- **THEN** the backend checks the corresponding App Cfg layout and the Refloat release's move limit before admitting UART tilt

#### Scenario: Unsupported or unverified setup

- **WHEN** the selected controller's versions or current settings cannot establish the supported UART tilt configuration
- **THEN** the backend sends no virtual joystick input

#### Scenario: Shared UART state

- **WHEN** both a receiver and the app send UART remote input
- **THEN** the app leaves arbitration to the stock firmware and makes no receiver-priority assumption

### Requirement: Bounded Remote tilt dispatch

Remote tilt SHALL refresh at a default interval of 50 ms while authorized and held. It SHALL skip busy held ticks, expire a pending neutral before submission, cancel on foreground or client loss, and preserve riding telemetry priority. Release SHALL end the held gesture and give neutral the next eligible write slot.

#### Scenario: Congested transport

- **WHEN** a telemetry reply or BLE flow control delays transmission
- **THEN** older tilt input is replaced or expires, missed ticks do not accumulate, and the connection continues its ride polling

#### Scenario: Brief balancing telemetry gap

- **WHEN** a held gesture outlasts fresh balancing evidence and the last observation was normal balancing
- **THEN** the backend pauses non-neutral writes and retains the held gesture for a bounded grace period
- **AND** confirmed disengagement or expiry ends the gesture

### Requirement: Native safety and access gates

The native backend SHALL authorize each Refloat control through one connection-scoped device mutation coordinator against the current connection generation, selected route, exact compatibility profile, firmware access mode, authoritative control state, latest board state, and pending operation immediately before scheduler submission. The coordinator SHALL be the sole authority for Refloat writes and controller shutdown; no control owner may retain a parallel lock or direct write path. All controls require a ready read/write connection. Package disablement and flywheel enablement additionally require an idle board; package disablement requires normal package mode; flywheel enablement requires ready package state and normal package mode. Flywheel disablement requires authoritative flywheel mode but MUST remain available while the package run state is active and normalized as riding because upstream command 22 performs `state_flywheel_off` followed by `flywheel_stop`. While authoritative package mode is flywheel, every device mutation, including controller shutdown, MUST be rejected except that exact command 22 off transition. Fatal clearing requires a latched fatal error with no active firmware fault and non-flywheel package mode. Lighting changes MAY occur while riding when lighting capability is present but MUST NOT occur in flywheel mode. A rejected action MUST send no board command and MUST leave authoritative state unchanged apart from a bounded error or cleared stale pending marker.

#### Scenario: Read-only firmware

- **WHEN** any Refloat control is requested on an audited test-version controller
- **THEN** the backend returns `invalid_state`, sends no mutating packet, and preserves the current control state

#### Scenario: Disable while riding

- **WHEN** package disablement is requested while the latest authoritative ride state is not exactly idle
- **THEN** the backend returns `invalid_state` without sending command 12

#### Scenario: Flywheel enable precondition failure

- **WHEN** flywheel enablement is requested while Refloat is not idle and ready in normal mode
- **THEN** the backend returns `invalid_state` without sending command 22

#### Scenario: Active flywheel disable

- **WHEN** exact flywheel disable is requested while authoritative package mode is flywheel and its run state is normalized as riding
- **THEN** the backend sends only command 22 off and waits for telemetry to confirm normal mode

#### Scenario: Flywheel-mode mutation exclusion

- **WHEN** package enablement, lighting, fatal clearing, or any other device mutation is requested while authoritative package mode is flywheel
- **THEN** the backend returns `invalid_state` and sends no mutating packet, while an eligible request to disable flywheel may send only command 22

#### Scenario: Active fatal fault

- **WHEN** fatal clearing is requested while the underlying firmware fault remains active
- **THEN** the backend returns `invalid_state`, keeps the fatal latch, and sends no command 36

#### Scenario: Riding lighting change

- **WHEN** a ready read/write connection in non-flywheel package mode with lighting capability requests a new LED or headlight state while riding
- **THEN** the backend permits the runtime lighting action without changing package configuration or ride persistence

#### Scenario: Shutdown competes with Refloat mutation

- **WHEN** controller shutdown is pending and a Refloat action arrives, or a Refloat action is pending and shutdown arrives
- **THEN** the shared mutation coordinator returns `invalid_state` for the competing action and emits no second mutation

### Requirement: Serialized route-correct control lifecycle

Every Refloat control write, lighting status request, confirmation probe, and controller shutdown SHALL use the selected controller route exactly once through the connection-wide bounded VESC request scheduler. At most one frontend mutation action MAY be pending. Due riding telemetry SHALL retain priority over control-state refresh work, while an accepted user action SHALL be processed ahead of auxiliary discovery and background control refresh. Lighting status SHALL be queried on ready entry, after reconnect, after a lighting action, and at a bounded low cadence while lighting is available. One-way package, flywheel, and fatal commands SHALL be confirmed through subsequent scheduled telemetry rather than by fabricating an acknowledgement; shutdown SHALL report only scheduler acceptance and then follow its bounded connection-loss lifecycle. Timeout, malformed response, disconnect, route replacement, or generation change SHALL terminate the matching action, clear its pending marker, and MUST NOT allow a stale response to mutate the replacement connection.

#### Scenario: Direct control

- **WHEN** an accepted control targets a direct controller
- **THEN** the scheduler sends the exact unwrapped Refloat command and associates any response or confirmation with the current action

#### Scenario: CAN-routed control

- **WHEN** an accepted control targets a selected CAN controller
- **THEN** VESC routing wraps the exact Refloat command once for that CAN ID and the response is attributed only to that route and generation

#### Scenario: Competing action

- **WHEN** a second control action arrives while another control action is pending
- **THEN** the backend returns `invalid_state` without growing a second control queue or sending the second command

#### Scenario: Unconfirmed one-way command

- **WHEN** a package, flywheel, or fatal command is sent but telemetry does not confirm it within the bounded deadline
- **THEN** the request returns `unavailable`, authoritative state is not optimistically changed, and normal telemetry scheduling continues

#### Scenario: Reconnect during action

- **WHEN** the connection generation changes while a control action is pending
- **THEN** the old action terminates, Refloat control state returns to loading, and the new generation re-establishes capability and state before accepting another action

### Requirement: Authoritative live-only control state

Native services SHALL maintain complete Refloat control state independently of WebView lifetime. Starting or ending an action, confirming a value, entering reconnect or losing availability SHALL publish a newer complete snapshot. Control state SHALL remain live-only and MUST NOT enter Board Profiles, session samples, session events, exports or Tune storage.

#### Scenario: Authoritative control observations

- **WHEN** the backend derives live control state
- **THEN** normalized package telemetry supplies package and flywheel values, INFO supplies lighting availability and command 20 or 202 responses supply current lighting values
- **AND** fatal-latch state remains distinct from active faults

#### Scenario: Frontend recreation

- **WHEN** the WebView is recreated while the native board connection remains ready
- **THEN** `state.get` restores the complete current Refloat controls and any pending action without requiring the frontend to rediscover device protocol state

#### Scenario: External lighting change

- **WHEN** Refloat lighting changes outside Float View and a later bounded lighting refresh succeeds
- **THEN** the backend publishes the returned LED and headlight values in a newer authoritative snapshot

#### Scenario: Fatal latch without active fault

- **WHEN** telemetry from a profile with fatal clearing reports a fatal latch after the underlying firmware fault has ended
- **THEN** state reports the latch as true, the active fault as false, and fatal clearing as clearable

#### Scenario: Disconnect

- **WHEN** the active connection is removed
- **THEN** its Refloat control state and pending action are removed without persisting them into board or session history

### Requirement: Coordinated semantic and full-configuration controls

Semantic package, flywheel, lighting, and fatal-error controls SHALL retain their dedicated exact-version commands and authoritative confirmation behavior when full Refloat configuration is available. They SHALL use the same native mutation coordinator as configuration write and Tune apply, SHALL invalidate or refresh current configuration values when a confirmed semantic action changes a serialized configuration field, and MUST NOT be reimplemented as frontend edits to the generated form. While flywheel mode is active the coordinator SHALL reject every device mutation except the exact eligible command 22 transition that disables flywheel. Entering flywheel SHALL invalidate loaded current configuration values; they MUST remain unavailable until normal mode is confirmed and a fresh command-93 read succeeds. A configuration write SHALL not optimistically alter semantic control state; immediate scheduled response/telemetry refresh SHALL re-establish any affected package or lighting state.

#### Scenario: Package state changes outside editor

- **WHEN** a confirmed semantic package action changes a value represented by the loaded configuration schema
- **THEN** the native owner marks current configuration values stale and requires a fresh command-93 read before a full write

#### Scenario: Full write affects live controls

- **WHEN** a verified full configuration changes package or lighting-related values
- **THEN** the native owner schedules the applicable authoritative telemetry or lighting refresh and updates semantic state only from that source rather than from the submitted draft

#### Scenario: Independent lighting runtime state

- **WHEN** runtime lighting state is not part of the persistent schema value being edited
- **THEN** the dedicated lighting control continues independently while respecting the shared mutation coordinator, and the UI distinguishes current runtime state from the persistent startup default

#### Scenario: Flywheel protects temporary configuration

- **WHEN** telemetry confirms entry into flywheel mode
- **THEN** all loaded current configuration values become stale and every mutation except eligible flywheel disable is rejected until normal mode and a fresh current read are confirmed

### Requirement: Authoritative flywheel transition confirmation ordering

The native application service SHALL apply each current-generation authoritative telemetry sample to the sole mutation coordinator before enforcing exclusions implied by the sample's package mode. A pending flywheel enable SHALL complete successfully when telemetry first reports flywheel mode. A pending flywheel disable SHALL remain pending across repeated flywheel-mode telemetry and SHALL complete only when later authoritative telemetry reports non-flywheel mode. Every other pending mutation SHALL fail when newly authoritative flywheel mode prohibits it, and no late cancellation or timeout callback may replace a completed result.

#### Scenario: Confirm flywheel enable

- **WHEN** command 22 enable is pending and current-generation telemetry reports flywheel package mode
- **THEN** the action completes successfully with flywheel enabled before flywheel-mode exclusions are applied

#### Scenario: Preserve flywheel disable

- **WHEN** command 22 disable is pending and another current-generation sample still reports flywheel mode
- **THEN** the action remains pending and eligible until normal-mode telemetry confirms the transition or the existing bounded deadline expires

#### Scenario: Confirm flywheel disable

- **WHEN** an eligible pending flywheel disable later receives current-generation normal-mode telemetry
- **THEN** the action completes successfully with flywheel disabled and no timeout diagnostic

#### Scenario: Fail prohibited pending mutation

- **WHEN** authoritative telemetry enters flywheel mode while a non-flywheel mutation is still pending
- **THEN** that mutation fails once, its marker is cleared, and no additional prohibited command is transmitted

#### Scenario: Late failure callback

- **WHEN** a cancellation or timeout callback arrives after the matching Refloat action already completed or when none is pending
- **THEN** it is a no-op that publishes no false timeout and does not alter current control state

### Requirement: Source-faithful lighting status queries

For every audited Refloat lighting wire family, a route-correct, shape-valid lighting request whose complete mutation mask is zero SHALL be treated as a read-only status query. The current LED and headlight state SHALL be returned without changing either value. Query flags MUST NOT be interpreted as desired state, and query availability MUST remain independent of idle, riding, or flywheel package mode. Any nonzero supported mask SHALL remain a mutation subject to all existing access and flywheel exclusions.

#### Scenario: Legacy zero-mask query

- **WHEN** a peer with the legacy lighting profile sends exact command 202 with mask zero
- **THEN** current lighting state is returned and simulated lighting state remains unchanged

#### Scenario: Stable zero-mask query

- **WHEN** a peer with the stable lighting profile sends exact command 20 with its complete four-byte mask equal to zero
- **THEN** current lighting state is returned and simulated lighting state remains unchanged

#### Scenario: Query while flywheel is active

- **WHEN** a bounded lighting status refresh with mask zero occurs while authoritative package mode is flywheel
- **THEN** the read succeeds without mutation while every nonzero-mask lighting request remains rejected

### Requirement: IMU-timeout mutation safety

For an audited release with IMU-timeout alerts, the backend SHALL require a fresh, confirmed inactive timeout state before package state changes, flywheel enable, edited configuration writes, or Tune application. Active or unknown state SHALL block those submissions. Timeout alone MUST NOT create a fatal latch or authorize fatal clear. Existing flywheel-disable and lighting rules SHALL remain in force.

#### Scenario: Active timeout

- **WHEN** command 35 reports an active IMU timeout and a guarded operation is requested
- **THEN** the backend rejects it before board traffic without treating the timeout as a VESC firmware fault

#### Scenario: Unknown or stale inactive state

- **WHEN** the first command-35 observation is unavailable, a read fails, or previously inactive evidence expires
- **THEN** guarded operations remain unavailable even if fast telemetry continues

#### Scenario: Timeout authority changes while a write is queued

- **WHEN** a guarded operation waits in the scheduler and an intervening alert read reports an active timeout, fails, or leaves inactive evidence expired
- **THEN** the backend cancels the operation before transmitting it, releases its pending state, and preserves eligible flywheel-disable and lighting actions

#### Scenario: Recovery and escape

- **WHEN** current-generation command 35 confirms timeout inactive
- **THEN** ordinary safety and access conditions determine guarded-write eligibility; an eligible flywheel-disable action remains possible during timeout

### Requirement: Independent limited lighting compatibility

The backend SHALL keep audited control profiles and qualify modern lighting separately on a validated limited Refloat connection. It SHALL issue one zero-mask command-20 query on the selected route per generation, validate the exact reply before exposing lighting, and report lighting writability separately from other controls.

#### Scenario: Lighting qualifies

- **WHEN** the current selected route returns a valid lighting status for the limited probe
- **THEN** LEDs and headlights are available and may be toggled on a writable controller in fresh normal mode
- **AND** each change sets only the requested bit and completes after the returned state confirms the request

#### Scenario: Lighting does not qualify

- **WHEN** the probe times out or returns malformed or unrelated data
- **THEN** lighting remains unavailable, telemetry and configuration retain their own availability, and no alternate command is attempted
- **AND** legacy command 202 continues to be selected only by an applicable audited profile

#### Scenario: Other limited mutations are denied

- **WHEN** a caller requests package or flywheel changes, fatal clear, remote tilt, wheel diameter, firmware recording or controller shutdown on a limited connection
- **THEN** the backend rejects the operation with `invalid_state` and emits no device mutation for it

#### Scenario: Queued or stale request

- **WHEN** a lighting write loses generation, selected-route or fresh normal-mode authority before submission
- **THEN** the backend sends no lighting mutation

#### Scenario: Audited behavior remains intact

- **WHEN** an audited beta2/beta3 or other existing verified profile is active
- **THEN** its exact controls, timeout and freshness checks, flywheel-disable escape and mandatory configuration readback retain their existing semantics
