## MODIFIED Requirements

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

## ADDED Requirements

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
