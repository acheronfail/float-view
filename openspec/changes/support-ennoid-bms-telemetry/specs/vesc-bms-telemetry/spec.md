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

- **WHEN** a direct, preferred, or privately hinted controller route reaches readiness without a complete CAN inventory
- **THEN** auxiliary discovery performs its own low-priority bounded ping and sequential firmware pass

#### Scenario: Auxiliary discovery overflow

- **WHEN** normalized CAN IDs or recognized BMS nodes exceed their respective bounds
- **THEN** BMS state becomes unavailable with a bounded diagnostic, no partial BMS route is selected, and the controller connection continues unchanged

#### Scenario: ENNOID release identity

- **WHEN** an exact type 1 release with test marker zero and one configuration slot matches the following catalog on a direct, preferred or automatically selected route
- **THEN** it qualifies for telemetry only, including when discovered through a reused CAN inventory

| Firmware | Exact hardware names                                                                                |
| -------- | --------------------------------------------------------------------------------------------------- |
| 6.00     | ENNOID-XLITE-12, ENNOID-XLITE-24, ENNOID-XLITE-12-V2, ENNOID-XLITE-24-V2                            |
| 6.02     | ENNOID-XLITE-24-V2, ENNOID-XLITE-24-V3, ENNOID-XLITE-24-V4, ENNOID-MASTER-XLITE                     |
| 6.05     | ENNOID-XLITE-24-V3, ENNOID-XLITE-12-V4, ENNOID-XLITE-24-V4, ENNOID-XLITE-32-V4, ENNOID-MASTER-XLITE |
| 6.06     | ENNOID-XLITE-12-V4, ENNOID-XLITE-24-V4, ENNOID-XLITE-32-V4, ENNOID-MASTER-XLITE                     |

#### Scenario: Unverified ENNOID release

- **WHEN** an ENNOID-prefixed type 1 CAN identity falls outside the catalog, including firmware 6.00
- **THEN** it qualifies for display only and cannot inherit stock telemetry or configuration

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
