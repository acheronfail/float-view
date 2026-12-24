# VESC BMS Telemetry Specification

## Purpose

Define bounded, read-only discovery, routing, decoding, polling, and lifecycle behavior for supported VESC battery-management systems.

## Requirements

### Requirement: Audited auxiliary-node compatibility discovery

The native backend SHALL classify all structurally valid local and probed CAN firmware identities. Only stock `HW_TYPE_VESC_BMS` 6.00, hardware name `VBMS32` with `HW_TYPE_CUSTOM_MODULE` 6.06 and the ENNOID releases below SHALL qualify for BMS telemetry. An exact local BMS SHALL become the primary BMS-only device immediately and MUST NOT enter auxiliary controller discovery.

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

- **WHEN** a direct, preferred, or privately hinted controller route reaches readiness without a complete CAN inventory, explicit BMS route or learned BMS hint
- **THEN** auxiliary discovery performs its own low-priority bounded ping and sequential firmware pass

#### Scenario: Auxiliary discovery overflow

- **WHEN** normalized CAN IDs or recognized BMS nodes exceed their respective bounds
- **THEN** BMS state becomes unavailable with a bounded diagnostic, no partial BMS route is selected, and the controller connection continues unchanged

#### Scenario: ENNOID release identity

- **WHEN** an exact type 1 release with test marker zero and one configuration slot matches the following catalog on a direct, preferred or automatically selected route
- **THEN** it qualifies for telemetry, including when discovered through a reused CAN inventory

| Firmware | Exact hardware names                                                                                |
| -------- | --------------------------------------------------------------------------------------------------- |
| 6.00     | ENNOID-XLITE-12, ENNOID-XLITE-24, ENNOID-XLITE-12-V2, ENNOID-XLITE-24-V2                            |
| 6.02     | ENNOID-XLITE-24-V2, ENNOID-XLITE-24-V3, ENNOID-XLITE-24-V4, ENNOID-MASTER-XLITE                     |
| 6.05     | ENNOID-XLITE-24-V3, ENNOID-XLITE-12-V4, ENNOID-XLITE-24-V4, ENNOID-XLITE-32-V4, ENNOID-MASTER-XLITE |
| 6.06     | ENNOID-XLITE-12-V4, ENNOID-XLITE-24-V4, ENNOID-XLITE-32-V4, ENNOID-MASTER-XLITE                     |

#### Scenario: Unverified ENNOID release

- **WHEN** an ENNOID-prefixed type 1 CAN identity falls outside the catalog, including firmware 6.00
- **THEN** it qualifies for display only and cannot inherit stock telemetry or configuration

### Requirement: Deterministic BMS route selection

The backend SHALL select a local VBMS, an explicit CAN route, a verified learned route or the sole supported CAN VBMS. During automatic enumeration, zero supported candidates SHALL produce `unsupported` for recognized BMS identities or `not_found` otherwise, one SHALL be selected, and more than one SHALL produce `ambiguous` with no values polling. The backend MUST NOT automatically select by CAN ordering or controller-cached BMS data.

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

### Requirement: Bounded direct BMS values decoding

The backend SHALL request `COMM_BMS_GET_VALUES = 96` on the selected BMS route and publish a snapshot only after decoding one complete source-defined response for the selected firmware. It SHALL bound cell and temperature counts to 50 each, balancing flags to booleans, status content to 40 bytes, all arrays and remainders exactly, and every numeric result to a finite value.

#### Scenario: Direct request

- **WHEN** the selected VBMS is the local BLE endpoint
- **THEN** the backend sends payload `[96]` in the normal VESC frame

#### Scenario: CAN-forwarded request

- **WHEN** the selected VBMS is on CAN ID `42`
- **THEN** the backend sends payload `[34, 42, 96]` in the normal VESC frame and accepts only a response reporting CAN ID `42`

#### Scenario: Complete legacy response

- **WHEN** a stock legacy command-96 response contains `c` cells, `t` temperature sensors, and exactly `58 + 3c + 2t` bytes including the command
- **THEN** the backend publishes all fixed values with nullable data version and status

#### Scenario: Complete extended response

- **WHEN** the fixed response is followed by one data-version byte and one bounded NUL-terminated status with no remainder
- **THEN** the backend publishes both optional fields with the same complete snapshot

#### Scenario: Malformed variable data

- **WHEN** a response reports more than 50 cells or temperatures, lacks bytes implied by a count, contains a balancing byte other than zero or one, has a non-finite decoded value, mismatches its selected CAN route, has an unterminated or oversized status, or leaves another remainder
- **THEN** no partial snapshot is published and the failure contributes to bounded BMS unavailability

#### Scenario: ENNOID short response

- **WHEN** a selected ENNOID 6.00 returns a complete reply ending immediately after the lifetime counters
- **THEN** preserve IC temperature, omit pressure, data version and status, and treat the fixed zero health slot as absent in the live display and ride history

#### Scenario: ENNOID state bytes

- **WHEN** the selected ENNOID release is 6.02 or 6.05
- **THEN** the decoder requires two opaque bytes after the lifetime counters on 6.02 or a zero pressure slot followed by two opaque bytes on 6.05, with no remainder
- **AND** pressure, IC temperature, data version and status are absent

#### Scenario: ENNOID status text

- **WHEN** the selected ENNOID release is 6.06
- **THEN** the decoder requires the zero pressure slot, data version and bounded terminated status, with absent pressure and IC temperature
- **AND** the exact status `Charging` yields the shared `CHARGING` signal

#### Scenario: Incorrect ending

- **WHEN** a selected device returns an incomplete or malformed ending
- **THEN** the poll fails without retrying another profile or publishing partial values

### Requirement: Serialized subordinate BMS polling

All discovery and polling commands SHALL use one connection-wide bounded VESC request scheduler with explicit expected-response context. While awaiting an auxiliary CAN scan after activation, it SHALL admit one direct Refloat telemetry or lighting observation at a time. All other pairs SHALL remain serialized. Controller identification and due Refloat telemetry SHALL have priority over auxiliary discovery and normally one-hertz BMS polling.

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

#### Scenario: A scan takes several poll intervals

- **WHEN** an auxiliary scan is outstanding and direct telemetry becomes due behind a queued configuration request
- **THEN** direct observations continue during discovery and the configuration request waits for both outstanding replies or their deadlines
- **AND** forwarded reads, controls, configuration transactions, other discovery and duplicate observations cannot join the scan

### Requirement: Standalone direct BMS polling lifecycle

A BMS-only connection SHALL select the direct BMS route, request bounded read-only command-96 values after reaching ready, replace its live snapshot on valid responses, and retain the existing bounded unavailable/recovery behavior. It MUST NOT persist BMS values or create, resume, or interrupt a ride session.

#### Scenario: Direct values arrive

- **WHEN** a ready BMS-only device returns a valid direct `COMM_BMS_GET_VALUES` response
- **THEN** authoritative state becomes attached with the decoded live snapshot and schedules the next bounded direct poll

#### Scenario: Direct values are unavailable

- **WHEN** the standalone BMS misses the configured bounded response threshold while BLE remains connected
- **THEN** BMS state becomes unavailable while the active BMS connection remains ready and eligible to recover on a later valid response

#### Scenario: Saved BMS-only connection

- **WHEN** an exact direct VBMS is connected with saved intent
- **THEN** the backend remembers it as a BMS before publishing readiness without creating a durable session, location track, controller identity, or historical BMS row

### Requirement: Saved standalone BMS names

The Connect tab SHALL identify a recognized saved standalone BMS by its custom name or advertised name and connect to it without a first-time prompt. The saved BMS view SHALL allow setting or clearing the custom name. Saved BMS devices MUST NOT appear as boards in Sessions.

#### Scenario: First connection as guest

- **WHEN** a previously unknown standalone BMS is connected as a guest
- **THEN** the live BMS view opens without a Rename action or a saved association

#### Scenario: Rename and reconnect

- **WHEN** a user renames a saved standalone BMS
- **THEN** the BMS heading updates and its Connect row shows the same name after disconnecting or restarting
- **AND** selecting the row connects directly and revalidates the exact BMS identity without starting a ride

#### Scenario: Clear custom name

- **WHEN** a user saves an empty custom name
- **THEN** both views return to the advertised name

#### Scenario: No meaningful firmware identity

- **WHEN** a supported direct BMS reports no meaningful unique firmware ID
- **THEN** the backend can remember it using only its exact local Bluetooth association and does not infer a match on a different platform identifier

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

### Requirement: Private learned BMS route

For each saved board the backend SHALL privately remember the sole automatically discovered supported BMS CAN ID and meaningful firmware UUID after valid values arrive. It SHALL verify that route on subsequent connections without a full scan if no complete inventory or explicit route exists. Guests and standalone BMS connections MUST NOT read or write hints. Learning SHALL leave public profiles, revisions, logs and exports unchanged.

#### Scenario: Confirmed learned route

- **WHEN** a saved board reconnects after a restart and the remembered ID reports the same supported BMS UUID
- **THEN** request values on that ID without a CAN ping and require valid current values before attachment

#### Scenario: Stale route

- **WHEN** the remembered firmware probe fails, reports a different UUID or unsupported device, or the first values request fails
- **THEN** discard the hint and perform one bounded automatic discovery pass without delaying controller readiness or changing ride continuity
- **AND** learn a replacement only after successful automatic attachment

#### Scenario: Complete inventory takes precedence

- **WHEN** controller discovery already supplied a complete inventory and there is no manual BMS preference
- **THEN** use that inventory without a separate hint probe or scan and discard contradicted hints, including when multiple supported BMS nodes are visible

#### Scenario: Manual selection

- **WHEN** the owner sets or clears the preferred BMS ID
- **THEN** discard the learned BMS hint independently of the controller route and never fall back from an explicit ID

#### Scenario: Missing or unusable identity

- **WHEN** automatic discovery has no unique supported BMS with a meaningful UUID or receives no valid values
- **THEN** retain normal discovery and polling behavior without learning a new hint
