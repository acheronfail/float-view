## MODIFIED Requirements

### Requirement: Audited auxiliary-node compatibility discovery

The native backend SHALL classify all structurally valid local and probed CAN firmware identities. Only stock `HW_TYPE_VESC_BMS` 6.00 and hardware name `VBMS32` with `HW_TYPE_CUSTOM_MODULE` 6.06 SHALL qualify for BMS telemetry. An exact local BMS SHALL become the primary BMS-only device immediately and MUST NOT enter auxiliary controller discovery.

#### Scenario: Auxiliary discovery isolation

- **WHEN** an auxiliary generation runs or fails
- **THEN** discovery stays within 64 normalized CAN IDs and 16 BMS candidates without delaying readiness, preventing session creation, interrupting polling or changing controller continuity decisions

#### Scenario: Direct motor controller with CAN BMS

- **WHEN** the BLE endpoint identifies as `HW_TYPE_VESC` and its CAN network contains one exact supported stock VESC BMS or VBMS32 node
- **THEN** the controller can become ready directly while a bounded auxiliary pass discovers the CAN-routed VBMS independently

#### Scenario: Direct standalone VBMS

- **WHEN** the BLE endpoint identifies as an exact supported stock VESC BMS or VBMS32
- **THEN** the backend selects it as the direct BMS-only device without searching CAN for a motor controller

#### Scenario: Reused complete inventory

- **WHEN** controller discovery already probed every normalized CAN ID returned by the current generation's CAN ping
- **THEN** auxiliary discovery reuses those classified identities and does not repeat the complete ping and firmware pass

#### Scenario: Incomplete controller path

- **WHEN** a direct, preferred, or privately hinted controller route reaches readiness without a complete CAN inventory
- **THEN** auxiliary discovery performs its own low-priority bounded ping and sequential firmware pass

#### Scenario: Auxiliary discovery overflow

- **WHEN** normalized CAN IDs or recognized BMS nodes exceed their respective bounds
- **THEN** BMS state becomes unavailable with a bounded diagnostic, no partial BMS route is selected, and the controller connection continues unchanged

### Requirement: Serialized subordinate BMS polling

All discovery and polling commands SHALL use one connection-wide bounded VESC request scheduler with at most one request in flight and explicit expected-response context. Controller identification and due Refloat telemetry SHALL have priority over auxiliary discovery and normally one-hertz BMS polling.

#### Scenario: Riding telemetry is due

- **WHEN** a BMS poll and riding Refloat telemetry are both eligible
- **THEN** controller telemetry is sent first and the BMS poll waits for a later free request slot

#### Scenario: Firmware probe attribution

- **WHEN** sequential controller or BMS firmware probes traverse multiple CAN routes
- **THEN** each response is attributed only to the route recorded by its matching in-flight request and never to a stale global CAN ID

#### Scenario: BMS request timeout

- **WHEN** a selected BMS values request reaches its deadline
- **THEN** the request completes as failed, the serialized queue can advance, and controller polling continues

#### Scenario: BMS recovery

- **WHEN** three consecutive BMS polls time out or return malformed responses and a later poll returns a valid complete response
- **THEN** status first becomes `unavailable` while retaining the last snapshot and then recovers to `attached` with the newer snapshot

#### Scenario: Sustained read failures

- **WHEN** a selected direct or CAN BMS reaches three consecutive failed reads
- **THEN** the next delay is two seconds and doubles after each further failure, capped at 30 seconds, with a single pending retry
- **AND** a valid response or a new generation resets the delay

### Requirement: Deterministic BMS route selection

The backend SHALL select a directly connected local VBMS, an exact configured CAN route, or the sole automatically discovered CAN VBMS. Without a direct local VBMS or `preferredBmsCanId`, zero supported candidates SHALL produce `unsupported` for recognized BMS identities or `not_found` otherwise, one SHALL be selected, and more than one SHALL produce `ambiguous` with no values polling. The backend MUST NOT automatically select by CAN ordering or controller-cached BMS data.

#### Scenario: Unique CAN BMS

- **WHEN** automatic auxiliary discovery identifies exactly one valid CAN-routed VBMS
- **THEN** the backend selects that route and directly requests its values

#### Scenario: Multiple unconfigured BMS nodes

- **WHEN** automatic auxiliary discovery identifies two or more valid VBMS nodes and `preferredBmsCanId` is null
- **THEN** state becomes `ambiguous`, bounded display-safe candidates are published, and no BMS values request is sent to any candidate

#### Scenario: Preferred BMS omitted by ping

- **WHEN** `preferredBmsCanId` is `42`, the local endpoint is not a VBMS, and CAN ping is empty or omits ID `42`
- **THEN** the backend probes CAN route `42` directly and uses it only if it reports a valid VBMS identity

#### Scenario: Preferred BMS unavailable

- **WHEN** the configured BMS route times out, returns malformed firmware, or identifies a non-BMS
- **THEN** BMS state becomes `unavailable` and the backend does not fall back to another discovered BMS or affect controller readiness

#### Scenario: Active preference change

- **WHEN** the current Board Profile changes `preferredBmsCanId` while the controller connection is active
- **THEN** the backend invalidates only the auxiliary generation, probes the new exact route or resumes automatic discovery when cleared, and leaves the controller route and active session intact

#### Scenario: Recognized unsupported BMS

- **WHEN** a fresh or reused CAN inventory identifies only unsupported BMS firmware, or the preferred CAN ID identifies one
- **THEN** the backend reports unsupported without selecting a route, polling or granting configuration access
- **AND** within the 16-node BMS limit, automatic selection counts only supported nodes when both kinds are present

### Requirement: Hardware-specific firmware identity parsing

The firmware decoder SHALL parse one bounded common identity prefix and apply exact wire-layout tails. Motor-controller and VESC Express custom-module identities SHALL retain audited flags, firmware-name and optional-CRC requirements. Supported stock VESC BMS identities SHALL end after the common prefix and custom-configuration count. Malformed or unexpected remainders MUST NOT qualify as BMS. Auxiliary discovery SHALL apply the exact compatibility catalog after structural decoding.

#### Scenario: Source-faithful VBMS identity

- **WHEN** firmware version 6.00 reports a bounded hardware name, 12-byte UUID, pairing marker, test version, `HW_TYPE_VESC_BMS`, and custom-configuration count with no remainder
- **THEN** the decoder classifies it as a VBMS without requiring motor-only flags or a firmware name

#### Scenario: Source-faithful VBMS32 identity

- **WHEN** firmware version 6.06 reports hardware name `VBMS32`, `HW_TYPE_CUSTOM_MODULE`, the VESC Express capability bytes, terminated firmware name, and hardware CRC tail
- **THEN** the decoder structurally accepts the custom-module identity and auxiliary discovery classifies only that exact audited tuple as a BMS

#### Scenario: Unlisted custom module

- **WHEN** a structurally valid custom module has a hardware name other than VBMS32
- **THEN** it remains usable only for generic gateway inventory and is not selected or polled as a BMS

#### Scenario: Motor identity remains strict

- **WHEN** a motor-controller identity omits its required flags or terminated firmware name
- **THEN** the decoder rejects it even though its common prefix is parseable

#### Scenario: Malformed BMS tail

- **WHEN** a purported VBMS identity contains a truncated common prefix or unexpected trailing bytes
- **THEN** it is not retained as a BMS candidate and a bounded diagnostic is recorded

#### Scenario: VBMS discovery identity

- **WHEN** the backend decodes a VBMS UUID
- **THEN** the UUID stays in the discovery payload under [support diagnostics](../support-diagnostics/spec.md#requirement-privacy-by-construction) and is absent from frontend state, ordinary logs, errors and ride exports

#### Scenario: Recognition without admission

- **WHEN** a CAN node reports the complete stock BMS identity layout with a different version or a structurally valid VBMS32 custom module with an unlisted version
- **THEN** it is recognized for display only, while unrelated modules and malformed identities do not qualify

### Requirement: Independent BMS lifecycle and read-only safety

BMS status SHALL be one of `discovering`, `not_found`, `unsupported`, `attached`, `unavailable`, or `ambiguous`. A valid direct response in the current connection generation SHALL establish `attached`; identity alone MUST NOT. Reconnect SHALL revalidate BMS identity and liveness without controlling session continuity. BMS telemetry SHALL be read-only.

#### Scenario: Identity found before values

- **WHEN** a unique VBMS identity is detected but its first direct values request has not succeeded
- **THEN** BMS state remains non-attached and controller operation continues

#### Scenario: No BMS present

- **WHEN** bounded discovery completes without a recognized BMS identity
- **THEN** BMS status is `not_found` and the connection remains ready if controller requirements are satisfied

#### Scenario: Reconnect with missing BMS

- **WHEN** an active ride reconnects to the same controller but the prior BMS cannot be revalidated
- **THEN** the ride session resumes according to controller continuity while BMS status becomes unavailable and its last snapshot remains explicitly stale

#### Scenario: Active connection removed

- **WHEN** the active BLE device is explicitly disconnected, removed, or replaced
- **THEN** all live BMS candidates, route, status, and snapshot for that device are cleared

#### Scenario: Unsafe BMS request

- **WHEN** Float View polls an attached BMS or a standalone BMS without a user configuration request
- **THEN** BMS traffic is limited to identity, discovery, forwarding, and values-read commands required by telemetry

#### Scenario: Explicit standalone configuration

- **WHEN** a user requests a configuration operation on an admitted standalone BMS
- **THEN** the operation follows [VESC BMS configuration](../vesc-bms-configuration/spec.md) and remains independent of BMS polling state and ride-session continuity
- **AND** balance, reset, charge-control, bootloader, and firmware-write commands remain unavailable
