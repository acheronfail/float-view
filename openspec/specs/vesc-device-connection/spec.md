# vesc-device-connection Specification

## Purpose

Define bounded BLE discovery, direct and CAN controller identification, exact compatibility selection, route-correct connection lifecycles, and centralized device mutation authorization.

## Requirements

### Requirement: Bounded VESC BLE discovery and stream setup

Shared native BLE policy MAY observe advertisements without a service filter. Following VESC Tool, it SHALL publish a device only if it advertises Nordic UART or its exact Apple peripheral UUID or Android Bluetooth address matches a saved board. Saved status SHALL bypass only the advertisement check. Every connection SHALL still boundedly discover the required UART service and characteristics, enable notifications, and segment outbound frames to the available BLE write payload.

#### Scenario: Transport responsibilities

- **WHEN** establishing and using a stream
- **THEN** native adapters supply OS capabilities and execute GATT operations, while shared policy owns filtering, write-mode selection, bounded segmentation and ordered write admission
- **AND** platform payload restrictions and notification interoperability are preserved

#### Scenario: Default ATT MTU

- **WHEN** a compatible VESC exposes only the default BLE write payload
- **THEN** the backend segments complete VESC frames into safe chunks and completes identification and telemetry without requiring a larger MTU
- **AND** increased MTU is optional

#### Scenario: Setup element unavailable

- **WHEN** the UART service, required characteristic, or required notification capability is unavailable
- **THEN** setup fails within its deadline with bounded diagnostic context and does not enter `ready`

#### Scenario: Saved device omits advertised service

- **WHEN** a previously saved platform identifier advertises without the VESC UART service UUID after process restart or during reconnect
- **THEN** the backend publishes that exact device, may connect by its stored identifier, and still requires successful bounded UART service and characteristic validation

#### Scenario: Unknown device omits advertised service

- **WHEN** an advertisement lacks the UART service UUID and its identifier does not exactly match a saved board
- **THEN** the backend does not publish or connect it

### Requirement: Exact direct VBMS connection classification

After BLE UART setup, a structurally valid direct identity matching stock `HW_TYPE_VESC_BMS` version 6.00 or hardware name `VBMS32`, `HW_TYPE_CUSTOM_MODULE`, version 6.06 SHALL immediately establish a BMS-only connection. The backend MUST NOT run CAN controller discovery, Refloat negotiation, motor configuration, controller polling or controls, location capture, or durable-session work for that connection. All other identities SHALL retain the existing fail-closed controller or gateway path.

#### Scenario: Exact standalone VBMS connects

- **WHEN** the direct endpoint returns an exact supported VBMS firmware identity
- **THEN** the backend reaches `ready` as a BMS device and sends no CAN ping, forwarded controller probe, or Refloat request

#### Scenario: Numeric or custom Bluetooth name

- **WHEN** a peripheral advertises a numeric, default, or user-configured name but returns an exact supported VBMS identity
- **THEN** classification uses the firmware identity and not the advertised name

#### Scenario: Unlisted custom module

- **WHEN** a direct endpoint reports an unaudited version, hardware type, or hardware name
- **THEN** it does not become BMS-only and remains subject to existing bounded controller/gateway discovery

#### Scenario: BMS-only reconnect

- **WHEN** a BMS-only BLE connection is lost and the same device reconnects
- **THEN** the new generation revalidates the exact direct identity and resumes only direct BMS polling without creating a controller session

### Requirement: Saved identity precedes application readiness

After UART setup, the backend SHALL establish saved identity only in saved mode after a valid local VESC firmware response. It SHALL load the Board Profile before route selection. No durable session SHALL start until the route, supported controller, Refloat compatibility and telemetry setup reach application `ready`. Guest mode SHALL use the same bounded identity and compatibility checks without saving the board or loading a durable profile.

#### Scenario: First valid saved VESC transport

- **WHEN** a first-time saved-mode BLE peer supplies a valid local VESC firmware response
- **THEN** the backend resolves or creates the saved board using a stable opaque `deviceHistoryId` derived from meaningful board-level VESC identity when available, attaches the local platform association, publishes `savedDeviceId`, loads the default or imported Board Profile, and continues identification without creating a session

#### Scenario: Saved peer matches imported board

- **WHEN** a saved-mode BLE peer produces a stable logical identity already present in an imported board entry
- **THEN** the backend reuses that board, attaches the local platform association, and does not create a duplicate board or split its session history

#### Scenario: Stable identity unavailable

- **WHEN** a valid saved-mode VESC response has no meaningful stable board identity
- **THEN** the backend creates an opaque random logical identity, does not claim an automatic cross-platform physical match, and continues with normal saved-board setup

#### Scenario: First valid guest VESC transport

- **WHEN** a first-time guest BLE peer supplies a valid local VESC firmware response
- **THEN** the backend continues identification without saving the peer as a board or creating a session

#### Scenario: Arbitrary UART peer

- **WHEN** a BLE peer exposes UART but never supplies a valid local VESC firmware response
- **THEN** the backend fails identification without saving it as a board or creating a session in either tracking mode

#### Scenario: Negotiation completes in saved mode

- **WHEN** controller and telemetry negotiation completes after saved identity is established
- **THEN** application state becomes `ready` and exactly one durable session is created or resumed according to lifecycle rules

#### Scenario: Negotiation completes in guest mode

- **WHEN** controller and telemetry negotiation completes for a guest connection
- **THEN** application state becomes `ready` with live telemetry available and no durable session or saved-board identity

### Requirement: Explicit controller route

Every controller-bound firmware, Refloat, layout, telemetry, and adaptive-logging request SHALL use one established route that is either direct or CAN-forwarded to an ID from `0` through `253`. The command encoder SHALL apply CAN forwarding exactly once for a CAN route and SHALL leave direct commands unwrapped.

#### Scenario: Direct controller

- **WHEN** the BLE endpoint firmware identifies itself as a VESC motor controller
- **THEN** the backend establishes a direct route and sends Refloat discovery and telemetry requests without CAN forwarding

#### Scenario: CAN controller

- **WHEN** discovery selects controller CAN ID `42` behind a gateway
- **THEN** every applicable controller request is forwarded exactly once to CAN ID `42`

### Requirement: Gateway controller discovery

A valid local VESC-protocol endpoint other than a motor controller or [direct VBMS](#requirement-exact-direct-vbms-connection-classification) SHALL prove gateway capability via configured or discovered forwarded firmware probes.

#### Scenario: Automatic gateway inventory

- **WHEN** no CAN preference is configured and no private automatic hint matches
- **THEN** the backend performs bounded CAN discovery, normalizes at most 64 valid unique IDs, sorts them by CAN ID and probes firmware sequentially
- **AND** only devices with parseable VESC hardware type are retained as motor controllers

#### Scenario: One VESC among mixed CAN devices

- **WHEN** CAN discovery returns a VESC motor controller together with non-VESC nodes
- **THEN** the backend selects the sole VESC candidate and ignores the other nodes as telemetry targets

#### Scenario: No VESC controller

- **WHEN** bounded discovery and firmware probing find no VESC motor controller
- **THEN** the connection fails without choosing an unprobed or non-VESC CAN node

#### Scenario: Duplicate and invalid ping IDs

- **WHEN** a gateway returns duplicate IDs or values outside `0` through `253`
- **THEN** the backend discards invalid values, probes each valid unique ID at most once per scan, and keeps all work bounded

#### Scenario: Excessive CAN IDs

- **WHEN** discovery produces more than 64 normalized unique IDs
- **THEN** the connection fails with `too_many_can_devices`, probes no truncated subset as though it were complete, and directs the user to configure a CAN ID

#### Scenario: Generic forwarding endpoint

- **WHEN** a non-motor VESC-protocol endpoint has a name other than VESC Express but successfully forwards a configured or discovered controller firmware request
- **THEN** the backend treats it as a gateway without relying on its advertised or hardware display name

### Requirement: Configured CAN route

When a gateway-connected saved board has `preferredCanId`, the backend SHALL probe that CAN route directly without requiring CAN ping to advertise it. The preference SHALL be authoritative until changed or cleared and MUST NOT apply when the BLE endpoint is itself a VESC motor controller.

#### Scenario: Ping omits configured controller

- **WHEN** `preferredCanId` is `42`, the BLE endpoint is a gateway, and CAN ping is empty or omits `42`
- **THEN** the backend probes CAN ID `42` directly and can reach `ready` when it is a compatible VESC

#### Scenario: Configured route is wrong

- **WHEN** the configured ID times out or reports non-VESC or incompatible firmware
- **THEN** the connection fails within its deadline with `preferred_controller_unavailable` for an absent/non-VESC target, `unsupported_controller` for unsupported VESC firmware, or `controller_changed` for a stored UUID mismatch, and does not silently select another CAN ID

#### Scenario: Preference on direct connection

- **WHEN** a saved board has a CAN preference but its BLE endpoint identifies as a VESC motor controller
- **THEN** the backend uses the direct route and does not forward controller commands

### Requirement: Multiple-controller selection

When discovery finds more than one VESC motor controller, the backend SHALL pause before Refloat negotiation and publish at most 16 candidates sorted by CAN ID. Each candidate SHALL contain CAN ID, hardware/model name when available, firmware name when available, VESC version, and `vescSupported`. It MUST NOT expose firmware UUIDs, hide unsupported motor controllers, or silently select a candidate. Accepted choices SHALL update the saved Board Profile or only the guest's in-memory route.

#### Scenario: Ambiguous gateway

- **WHEN** discovery identifies two compatible VESC controllers
- **THEN** connection state becomes `selecting_controller`, both display-safe candidates are published, and no controller reaches telemetry polling until a selection is accepted

#### Scenario: Supported and unsupported controllers

- **WHEN** discovery identifies more than one motor controller and at least one VESC firmware version is unsupported
- **THEN** all controllers remain visible, unsupported candidates are marked and cannot be selected, and the backend does not silently choose a supported candidate

#### Scenario: Candidate overflow

- **WHEN** discovery finds a seventeenth VESC motor controller
- **THEN** the connection fails with `too_many_controllers`, publishes no truncated candidate list, and directs the user to configure a CAN ID when the connection is saved

#### Scenario: Valid saved selection

- **WHEN** the user selects a candidate from the current saved-mode discovery generation
- **THEN** the backend atomically merges its CAN ID into the latest Board Profile without overwriting other fields, advances the profile revision once, clears the candidates, resumes compatibility negotiation on that route, and can reach `ready`

#### Scenario: Valid guest selection

- **WHEN** the user selects a candidate from the current guest-mode discovery generation
- **THEN** the backend stores the route only for the active connection, clears the candidates, resumes compatibility negotiation, and writes no Board Profile or saved routing hint

#### Scenario: Stale or unknown selection

- **WHEN** a selection names an ID outside the current candidates or arrives after disconnect, reconnect, or another selection
- **THEN** the backend returns `invalid_state` without changing the active route or any persisted preference

#### Scenario: Malformed selection

- **WHEN** a selection contains a missing, fractional, negative, nonnumeric, or greater-than-253 CAN ID
- **THEN** the backend returns `invalid_request` without changing the active route or persisted preference

#### Scenario: Frontend recreation during selection

- **WHEN** the WebView is recreated while controller selection is required
- **THEN** `state.get` restores the same bounded candidates, tracking mode, and selection state while native discovery remains authoritative

### Requirement: Exact supported compatibility families

The backends SHALL retain audited VESC and Refloat profiles and permit validated public Refloat fallback on supported VESC controllers. Unknown Refloat labels alone SHALL NOT reject a usable public read protocol or grant mutation authority. Existing identity, route and centralized mutation safety checks SHALL remain mandatory; stable releases SHALL NOT revoke audited beta support.

#### Scenario: Audited VESC core profile

- **WHEN** a direct or CAN-routed controller reports stable VESC 6.02, 6.05, 6.06, or 7.00 with the complete source-defined identity baseline
- **THEN** the backend selects `vescCoreReadOnly`, validates the route and Refloat capability, and can reach `ready` without assuming support for unconsumed VESC commands

#### Scenario: Stable identity variants

- **WHEN** VESC 6.02 omits the hardware-CRC suffix or VESC 6.05, 6.06, or 7.00 supplies the bounded suffix
- **THEN** both shapes decode through the same profile and any CRC remains non-public and is not used as a compatibility key

#### Scenario: Audited test build permits guarded writes

- **WHEN** an audited 6.02/6.05/6.06/7.00 controller reports a nonzero firmware test-version marker
- **THEN** the backend reaches `ready` after route and Refloat validation, allows read operations, and permits audited Refloat control operations through the same capability and safety checks as release firmware

#### Scenario: Malformed VESC identity

- **WHEN** a controller reports an unterminated name, a truncated UUID or flag baseline, or an unexpected unbounded remainder
- **THEN** discovery fails closed without requesting Refloat telemetry or creating a session

#### Scenario: Legacy Refloat session

- **WHEN** a direct or CAN-routed controller returns legacy Refloat INFO wire byte `10` from an audited source-package-1.0.x protocol family
- **THEN** the backend reports package version `1.0`, uses the fixed legacy telemetry and legacy lighting profile, and reaches `ready` without requesting dynamic layouts or claiming that the device reported patch `.0`

#### Scenario: Verified Refloat discovery

- **WHEN** a direct or CAN-routed controller reports a valid Refloat identity in a verified minor
- **THEN** the backend selects the [verified wire profile](#requirement-stable-refloat-minor-compatibility) and validates its required telemetry before reporting ready
- **AND** an observed suffix survives discovery and session provenance, including the complete `beta2` suffix on `1.3.1-beta2`

#### Scenario: Invalid INFO or unusable public protocol

- **WHEN** INFO has a malformed suffix or a release outside the verified minors fails the public read probe
- **THEN** the backend rejects discovery even if it recognizes individual command IDs

#### Scenario: Unsupported identity

- **WHEN** VESC identity is unsupported (including VESC 7.01 test builds), or Refloat identity/protocol cannot satisfy audited or limited admission
- **THEN** the backend reports the appropriate failure without creating a session or treating recognizable command IDs as sufficient evidence

#### Scenario: Flywheel write authorization

- **WHEN** authoritative package mode is flywheel and a caller requests a package, lighting, fatal, or other device mutation
- **THEN** centralized authorization emits no request, while an eligible flywheel-disable transition may emit only command 22

#### Scenario: Audited VESC shutdown profile

- **WHEN** a ready writable controller with audited Refloat mutation semantics reports stable VESC 6.05, 6.06, or 7.00 and authoritative ride state is idle outside flywheel mode
- **THEN** the backend exposes shutdown and may send exactly `[156, 0, 0]` through the selected route without inspecting hardware name

#### Scenario: VESC 6.02 has no shutdown command

- **WHEN** an otherwise supported controller reports VESC 6.02
- **THEN** the backend keeps shutdown unavailable and sends no command 156

#### Scenario: CAN-routed shutdown

- **WHEN** shutdown targets a selected CAN controller
- **THEN** the backend wraps `[156, 0, 0]` exactly once with `COMM_FORWARD_CAN` for that controller and does not emit direct or broadcast `CAN_PACKET_SHUTDOWN`

#### Scenario: Unsafe shutdown variants

- **WHEN** any caller requests forced shutdown, restart, broadcast shutdown, retry, or shutdown while the board is not authoritatively idle
- **THEN** the backend emits no mutation and returns the stable invalid-state or invalid-request error applicable to the malformed or unsafe request

#### Scenario: Shutdown disconnect lifecycle

- **WHEN** the current selected controller or BLE transport disappears after an accepted generation-scoped shutdown request
- **THEN** the backend treats the loss as intentional and suppresses reconnect, while a connection that remains healthy past the bounded intent window continues normally

### Requirement: Route-correct telemetry lifecycle

The backend SHALL serialize discovery and telemetry requests on the VESC stream, start polling only after the selected route and compatibility family are complete, and repeat route validation and layout negotiation after reconnect before resuming samples. Saved mode SHALL feed the durable session pipeline. Guest mode SHALL provide bounded live samples without ride history. Diagnostic capture is independent of tracking mode.

#### Scenario: Direct saved telemetry

- **WHEN** a supported saved-mode direct controller completes Refloat negotiation
- **THEN** direct polling produces persisted live samples and an automatic durable session

#### Scenario: Direct guest telemetry

- **WHEN** a supported guest-mode direct controller completes Refloat negotiation
- **THEN** direct polling produces live samples without a durable session, location track, or catalog update

#### Scenario: CAN saved telemetry

- **WHEN** a supported saved-mode CAN controller completes Refloat negotiation
- **THEN** polling remains forwarded to the selected CAN ID and samples are attributed to that saved board

#### Scenario: CAN guest telemetry

- **WHEN** a supported guest-mode CAN controller completes Refloat negotiation
- **THEN** polling remains forwarded to the selected CAN ID and live samples do not enter ride history

#### Scenario: Reconnect changes discovery generation

- **WHEN** BLE disconnects during identification or telemetry and later reconnects
- **THEN** stale responses from the old generation are ignored and the new generation validates its route before polling resumes with the retained tracking mode

#### Scenario: Reconnect reaches another controller

- **WHEN** reconnect cannot establish that the selected controller is the same controller that owns an active saved session
- **THEN** the backend closes that session as interrupted, fails with `controller_changed`, and appends no sample from the replacement controller; a guest reconnect uses the same bounded validation without creating history

### Requirement: Private learned controller identity

Only saved connections SHALL persist a meaningful controller UUID for reconnect validation. With no public `preferredCanId` and exactly one supported controller automatically discovered in saved mode, the backend SHALL store its CAN ID and UUID as a private hint. A public preference SHALL always take precedence. Guest connections SHALL never persist or update a learned hint or stable board identity.

#### Scenario: Controller identity in discovery and exports

- **WHEN** a firmware reply supplies a meaningful UUID
- **THEN** [support diagnostics](../support-diagnostics/spec.md#requirement-privacy-by-construction) retain it in the classified discovery packet. Frontend state, ordinary logs, controller-selection labels, errors and portable exports exclude it. A board-level identity may feed the versioned one-way digest for `deviceHistoryId`, but the raw UUID is never the archive identity

#### Scenario: Remembered saved controller still matches

- **WHEN** a remembered CAN route reports the same meaningful controller UUID after reconnect in saved mode
- **THEN** the backend confirms that route without presenting a new ambiguity prompt

#### Scenario: Remembered controller changed

- **WHEN** a private automatic hint reports a different meaningful UUID and no active session requires continuity
- **THEN** the backend invalidates that hint and returns to bounded discovery rather than recording the replacement silently

#### Scenario: Same automatic controller moved

- **WHEN** an active saved-session reconnect cannot find the privately remembered CAN ID but bounded discovery finds the same meaningful UUID at another CAN ID
- **THEN** the backend updates the private hint, re-establishes telemetry on the new route, and resumes the same session without prompting

#### Scenario: Preferred controller changed

- **WHEN** a public preferred route reports a different meaningful UUID
- **THEN** the backend fails with `controller_changed` and does not fall back to discovery

#### Scenario: Public preference edited

- **WHEN** the user changes or clears `preferredCanId` through Board Profile
- **THEN** the backend invalidates the UUID associated with the old public route and stores a new meaningful UUID only after the replacement preferred route succeeds

#### Scenario: Guest controller route

- **WHEN** a guest connection discovers or selects a controller route
- **THEN** the route is held only for that generation. No UUID, CAN preference or automatic hint is saved for reconnect. Guest discovery packets follow the same diagnostic policy as saved connections

#### Scenario: UUID unavailable

- **WHEN** supported firmware omits a meaningful UUID
- **THEN** identification continues using route, hardware type, and supported firmware identity without fabricating or exposing a UUID

### Requirement: Bounded initial identification recovery

After BLE UART notification setup, the native backend SHALL retry a missing initial direct VESC firmware response once with the identical idempotent read in the same connection and identification generation. The recovery attempt MUST remain within the bounded overall identification deadline, MUST NOT reconnect the BLE transport, and MUST NOT retry incompatible responses, failed route verification, or mutating commands. Gateway recovery is limited to the cases below.

#### Scenario: First direct firmware response is lost

- **WHEN** BLE UART setup succeeds, the first direct firmware request receives no response within its attempt window, and the same identification generation remains active
- **THEN** the backend sends one additional direct firmware request without reconnecting and can continue to `ready` from its valid response
- **AND** a late response may satisfy the identical retry, but older generations cannot mutate the new connection

#### Scenario: Both direct firmware responses are lost

- **WHEN** neither the original nor the one recovery request receives a valid firmware response
- **THEN** identification fails within its existing overall deadline and no third firmware request or durable session is created

#### Scenario: Connection generation changes before recovery

- **WHEN** the first direct firmware request times out after disconnect, reconnect, explicit cancellation, or another identification generation has begun
- **THEN** the backend sends no recovery request and the stale callback cannot alter current state

#### Scenario: Slow notification setup

- **WHEN** UART notifications become ready within the existing Bluetooth setup deadline
- **THEN** identification gets its own bounded window starting at notification readiness, unaffected by late setup callbacks
- **AND** discovery retries cannot restart that window or extend the reconnect limit

#### Scenario: Identification budget expires on a healthy link

- **WHEN** identification runs out of time while Bluetooth is still connected
- **THEN** outstanding discovery work is cancelled and the connection stays failed with a retryable identification issue until explicit retry or disconnect
- **AND** late responses cannot cause activation or a Bluetooth reconnect

#### Scenario: Waiting for a controller choice

- **WHEN** discovery publishes multiple candidates and waits for a selection
- **THEN** the identification clock pauses until a valid choice resumes the remaining budget, while disconnect, transport failure and any existing reconnect limit remain effective

#### Scenario: Fast initial scan

- **WHEN** the first CAN scan finishes too quickly to allow a booting controller to appear
- **THEN** the recovery scan waits for a minimum interval since the first scan started, within the same deadline
- **AND** a slow scan gets no additional delay, a successful first scan needs no wait, and disconnect cancels the delayed scan

#### Scenario: Gateway starts before the motor controller

- **WHEN** an automatic or manual connection completes its first CAN scan within the startup window and finds no motor, including an empty scan or only a BMS after a learned route timed out
- **THEN** the backend stays in identification and repeats discovery once on the same connection, using only the fresh inventory for selection and applying normal route, continuity and compatibility checks
- **AND** if the controller remains absent it reports the existing failure without starting telemetry or a new session

#### Scenario: Silent configured controller

- **WHEN** a configured CAN controller does not answer its firmware read during startup
- **THEN** the backend may repeat that read at most twice on the exact configured ID without scanning or selecting another route, then reports the usual failure if still silent

#### Scenario: Gateway recovery limits

- **WHEN** a motor responds but fails route verification, firmware is unsupported, inventory is malformed or excessive, or the startup budget expires
- **THEN** no further startup retry is allowed and existing failure or selection rules apply
- **AND** cancellation or generation replacement discards pending recovery and stale responses cannot advance discovery

### Requirement: Development connection diagnostics

Native backends SHALL provide bounded development console diagnostics for BLE setup and controller identification with stable stage, attempt, outcome, and final issue-code context. These diagnostics MUST NOT contain Bluetooth addresses, Apple peripheral UUIDs, launch tokens, raw packet contents, private controller UUIDs, or telemetry values. Routine connection diagnostics SHALL NOT be emitted to the console by production or non-debuggable application builds.

#### Scenario: Identification timeout in a development build

- **WHEN** a development or debuggable build exhausts initial identification recovery
- **THEN** its console diagnostics identify the BLE setup completion, direct-firmware attempts and outcomes, and final bounded failure code without private identifiers

#### Scenario: Same failure in a production build

- **WHEN** an equivalent routine connection failure occurs in a production or non-debuggable build
- **THEN** the backend still publishes normal authoritative failure state but emits no routine connection diagnostic to the console

### Requirement: Recoverable connection failure

An asynchronous identification failure SHALL retain a failed active connection with a bounded stable `connectionIssue`, tracking mode, saved identity only when established in saved mode, and already verified route and firmware information. Polling and new session creation MUST remain stopped. Retrying `device.connect` for the same failed `deviceId` SHALL start a new generation with the latest saved Board Profile or retained guest intent. A different active device remains invalid.

#### Scenario: Preferred CAN ID corrected

- **WHEN** a failed saved connection's Board Profile is updated and `device.connect` is requested again for the same device
- **THEN** the backend clears the old issue, starts a new bounded saved generation, and uses the updated preference

#### Scenario: Guest retry

- **WHEN** a failed guest connection is requested again for the same device
- **THEN** the backend clears the old issue, starts a new bounded guest generation, and does not create a saved board or read a persisted guest preference

#### Scenario: Different device while failed

- **WHEN** another device is requested while a failed active connection remains
- **THEN** the backend returns `invalid_state` and preserves the failed connection

#### Scenario: Disconnect from failure or selection

- **WHEN** the user disconnects while identification, controller selection, or failed state is active
- **THEN** the backend cancels that generation and removes the active connection through normal disconnect state changes without persisting guest state

### Requirement: Custom-configuration identity and routing

For audited controller firmware, native identity decoding SHALL retain a bounded non-public custom-configuration count and nullable hardware-configuration CRC when present without exposing either as a compatibility shortcut or public raw identity. The selected supported Refloat controller SHALL require custom configuration index `0` before configuration becomes available.

#### Scenario: Shared custom configuration protocol

- **WHEN** processing commands 92–95
- **THEN** shared Rust protocol code encodes and decodes each command for the direct route or exactly one selected CAN wrapper
- **AND** only the connection-wide scheduler submits requests, correlating command, route, chunk, operation and connection generation

#### Scenario: Direct custom configuration

- **WHEN** the selected direct controller reports at least one custom configuration
- **THEN** schema, current/default, and eligible write requests use index `0` without CAN wrapping

#### Scenario: CAN custom configuration

- **WHEN** the selected controller is at CAN ID 42
- **THEN** each command 92–95 request is wrapped exactly once for ID 42 and only its correlated response advances the operation

#### Scenario: No registered configuration

- **WHEN** a supported Refloat identity reports zero custom configurations or index `0` never answers
- **THEN** live telemetry may remain ready while Refloat configuration is unavailable and no guessed schema is used

#### Scenario: Stale chunk response

- **WHEN** a command-92 response belongs to an older route, offset, operation, or connection generation
- **THEN** the scheduler discards it without appending bytes or updating replacement configuration state

### Requirement: Centralized Refloat mutation authorization

The sole connection-scoped mutation coordinator SHALL check access, route, generation, qualified feature protocol, package and ride state, and pending work immediately before submission. Recognized VESC test firmware SHALL use the same guards as release firmware. Limited Refloat SHALL permit only separately qualified configuration writes, idle Tune apply, and lighting. In flywheel mode only eligible command 22 disablement SHALL be permitted.

#### Scenario: Competing semantic control

- **WHEN** a configuration write is verifying readback and a package, flywheel, lighting, or fatal control is requested
- **THEN** the later mutation is rejected without a second pending write

#### Scenario: Competing configuration write

- **WHEN** a semantic Refloat control is pending and a configuration write or Tune apply is requested
- **THEN** the configuration mutation is rejected without changing its current base revision

#### Scenario: Writable test firmware

- **WHEN** audited test-version firmware opens Refloat configuration
- **THEN** schema and current/default reads may succeed and write and Tune apply use the same capability and safety checks as release firmware

#### Scenario: Flywheel mutation authorization

- **WHEN** authoritative package mode is flywheel and any semantic control, command 95 write, or Tune apply is requested
- **THEN** centralized authorization sends no mutation unless the request is the eligible exact command 22 flywheel-disable transition

#### Scenario: Flywheel current read

- **WHEN** authoritative package mode is flywheel and command 93 current values are requested or received late
- **THEN** the request is not submitted or the response is discarded without creating a current revision, while schema and default reads remain eligible

### Requirement: Bounded framed-stream recovery

After malformed framed traffic, the shared receiver SHALL reacquire complete CRC-valid frames without trusting corrupted length fields or losing valid packets surrounding corruption. Recovery SHALL retain existing payload and buffer limits and bounded work per input. Normal fragmented frames SHALL retain their boundaries, including frame-like payload contents. Starting a new connection SHALL reset recovery state.

#### Scenario: Corruption between valid responses

- **WHEN** an input contains valid responses before and after a malformed frame
- **THEN** valid responses are delivered in order and malformed payloads are never dispatched

#### Scenario: False incomplete header after corruption

- **WHEN** corrupted traffic leaves an incomplete false candidate ahead of a complete CRC-valid response
- **THEN** recovery can accept the valid response without waiting for the false candidate's declared length

#### Scenario: Legitimate nested frame bytes

- **WHEN** an undamaged fragmented frame contains a complete frame-shaped byte sequence inside its payload
- **THEN** normal assembly preserves the outer frame and does not publish the embedded sequence separately

#### Scenario: Resource bounds and reconnect

- **WHEN** noise or malformed candidates approach resource limits or a replacement connection starts
- **THEN** work and retained bytes remain bounded and previous recovery state cannot affect the new connection

### Requirement: Actionable Refloat compatibility failures

A confirmed unusable Refloat identity or read protocol SHALL expose bounded display version metadata including its reported suffix and the verified minor ranges. The connection SHALL remain failed without automatic retries, telemetry or mutations. Retry and disconnect SHALL remain explicit actions, and a new connection generation SHALL clear prior failure metadata.

#### Scenario: Unsupported package

- **WHEN** a controller reports Refloat 1.4.0-beta1 but fails public read admission
- **THEN** the current complete snapshot retains that display version and the audited verified release list without admitting the package or creating a session

#### Scenario: Missing or malformed INFO

- **WHEN** INFO times out or cannot be decoded safely
- **THEN** the connection reports a retryable identification failure without claiming a detected unsupported version

#### Scenario: New connection generation

- **WHEN** the user retries or disconnects after compatibility failure
- **THEN** old version metadata is cleared and only current-generation replies can establish the next outcome

### Requirement: Refloat compatibility recovery presentation

The shared frontend SHALL show a specific unsupported-protocol explanation naming the board and reported package, offline verified-release guidance, secondary Check again, and primary Back to boards. The header SHALL identify unsupported Refloat and the generic diagnostics prompt SHALL be absent for this confirmed outcome. Pointer and keyboard actions SHALL activate once.

#### Scenario: Unsupported version recovery

- **WHEN** an unsupported-version snapshot arrives or the frontend is recreated
- **THEN** the dialog explains how a supported package or compatible Float View build resolves the issue and **View supported versions** reveals the verified minor ranges without disconnecting or claiming they cover every connectable version

#### Scenario: Check again

- **WHEN** Check again is activated
- **THEN** one explicit connection attempt starts in the current tracking mode and a repeated failure presents current details again

#### Scenario: Return to boards

- **WHEN** Back to boards, Escape, native Back, or the backdrop dismisses the dialog
- **THEN** the app disconnects and returns to the board list, preserving visible feedback if disconnect fails

#### Scenario: Ready limited connection

- **WHEN** an unknown release passes public read admission
- **THEN** no failed-connection dialog or mandatory update prompt appears; the Board actions trigger displays an accessible warning indicator and the dismissible menu describes available readings, recording and feature restrictions
- **AND** lighting, configuration and alert availability are presented from authoritative state without repeated confirmation on each connect

### Requirement: Stable Refloat minor compatibility

The shared backend and simulator SHALL select verified profiles by minor using the table and exceptions below for both stable and prerelease patches. Release examples in feature specs and fixtures illustrate this policy. Live and saved provenance SHALL preserve the observed identity, including any valid suffix. Legacy INFO `1.0` supplies only major and minor.

#### Scenario: Verified telemetry and control families

- **WHEN** a supported VESC controller reports a valid identity within a verified Refloat minor on a direct or CAN route
- **THEN** the backend selects the matching profile below and retains package and flywheel controls subject to centralized access and safety checks
- **AND** connection readiness still requires bounded packet validation. Configuration writes require separate schema validation and mutation authorization

| Refloat minor | Telemetry                                    | Lighting command                    | Fatal clear |
| ------------- | -------------------------------------------- | ----------------------------------- | ----------- |
| 1.0.x         | Fixed legacy, command 10                     | 202                                 | Unavailable |
| 1.1.x         | Dynamic, commands 31/32                      | 202                                 | Unavailable |
| 1.2.x         | Dynamic, commands 31/32 with firmware alerts | 20 except for the early betas below | 36          |
| 1.3.x         | Selectable, command 33 without command 32    | 20                                  | 36          |

#### Scenario: Early 1.2.0 lighting

- **WHEN** INFO reports `1.2.0-beta1`, `1.2.0-beta2` or `1.2.0-beta3`
- **THEN** lighting uses command 202 while dynamic telemetry, firmware alerts and fatal clearing remain available
- **AND** `1.2.0-beta4` uses command 20 with the same telemetry, alerts and fatal clearing

#### Scenario: Selectable telemetry alert profiles

- **WHEN** the selected minor is 1.3.x
- **THEN** patch zero retains the command-10 mode-0 active firmware-fault probe without IMU-timeout handling
- **AND** patches from 1.3.1 onward, including `1.3.1-beta2` and `1.3.1-beta3`, use command 35 for active alerts and IMU-timeout handling without a duplicate command-10 probe

#### Scenario: Unknown family or prerelease

- **WHEN** INFO reports a release beyond verified families such as 1.4.0, 2.0.0 or 1.4.0-beta1
- **THEN** a successful public read probe permits limited support. Configuration writes and lighting qualify independently under their own protocol and runtime state checks. An unusable public read protocol fails discovery

### Requirement: Refloat minor support guidance

Failure guidance SHALL list verified minor ranges, preserve the exact reported identity, and explain that the listed ranges cover stable and prerelease patches.

#### Scenario: Unsupported package explanation

- **WHEN** a board reports an unsupported Refloat prerelease
- **THEN** the guidance presents verified minor ranges and explains that other builds may connect with limited features
- **AND** existing explicit retry and disconnect recovery remains available

#### Scenario: Non-beta package support guidance

- **WHEN** a board reports an unsupported stable Refloat version, a numeric build suffix or a release candidate, including after a beta failure
- **THEN** its explanation presents the same verified minor ranges and preserves the reported version

### Requirement: Preserved audited compatibility semantics

Audited profiles SHALL retain their existing VESC identity, telemetry, control and submission semantics independently of the additional limited read path.

#### Scenario: Audited VESC semantics

- **WHEN** the backend selects an audited compatibility profile
- **THEN** the backends support audited VESC firmware 6.02, 6.05, 6.06, and 7.00 through an exact compatibility catalog mapped to one `vescCoreReadOnly` profile for the VESC-level commands Float View consumes, an exact shutdown capability for 6.05, 6.06, and 7.00, and the selected Refloat control profile. A VESC controller SHALL be supported only when `COMM_FW_VERSION` contains the complete bounded identity baseline, reports `HW_TYPE_VESC`, matches an exact catalog entry, and the selected route subsequently proves compatible Refloat INFO and release-selected telemetry behavior. Both zero and nonzero test-version markers on an audited version select read/write access. Unrecognized VESC versions SHALL remain ineligible for writes. Limited Refloat connections SHALL qualify each permitted write independently. Validated limited Refloat support does not broaden VESC admission. Read operations SHALL remain allowed on compatible connections, while Refloat writes and shutdown SHALL pass a centralized capability and safety check before encoding. A bounded four-byte hardware-CRC suffix MAY be absent or present according to the audited release fixture, but its value, the hardware or firmware display name, and the controller UUID MUST NOT broaden compatibility or shutdown availability.

#### Scenario: Audited mutation submission

- **WHEN** the backend selects an audited compatibility profile
- **THEN** the connection-scoped device mutation coordinator is the only path that may submit a Refloat write or controller shutdown and SHALL reject every mutating command while authoritative package mode is flywheel except an eligible command 22 request that disables flywheel. This mode check MUST occur immediately before scheduler submission so stale frontend state or a queued request cannot bypass it.

### Requirement: Bounded unknown Refloat read admission

An unknown Refloat release SHALL receive limited support only after bounded valid INFO v2 and a successful public core telemetry probe on an already verified direct or CAN route. Admission SHALL preserve its observed version and precede readiness, saved session activation and recording. Existing VESC admission SHALL remain unchanged.

#### Scenario: Future version uses an existing public read interface

- **WHEN** a supported VESC controller reports a valid release outside the verified families, such as 1.4.0-beta1 or 1.4.2, and passes the public core probe
- **THEN** it reaches ready with limited support and its actual bounded version/suffix, without a release registration or an alias to an audited version
- **AND** connecting and app-side recording are available. Lighting, configuration writes and idle Tune apply require their own protocol and runtime evidence. Other board mutations remain unavailable

#### Scenario: Candidate is not yet a usable connection

- **WHEN** valid INFO is received but the core probe is pending, malformed or times out
- **THEN** no ready state, saved session activation or durable sample is created before successful validation, and terminal failure uses the existing bounded recovery path

#### Scenario: Route or generation changes

- **WHEN** the selected route changes or a connection reconnects during or after limited admission
- **THEN** prior replies and capabilities cannot authorize the new generation and its own bounded probe is required

#### Scenario: Stable release does not retire working betas

- **WHEN** stable 1.4.2 becomes available or gains an audited profile
- **THEN** existing beta2/beta3 mappings retain their audited capabilities and exact provenance; shared implementation/evidence cleanup does not remove those boards' access
