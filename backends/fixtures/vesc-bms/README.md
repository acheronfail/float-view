# VESC BMS source-derived fixtures

`source-derived.json` is the immutable cross-platform byte source for stock VESC
BMS and VESC Express VBMS32 identities and command-96 values. Swift, Kotlin,
and conformance tests consume the same cases.

## ENNOID telemetry

[`ennoid.json`](ennoid.json) pins the manufacturer image URL and SHA-256 for
each identity and values pair. These are synthetic outputs from the images'
command 0 and 96 reply routines in a Cortex-M4 emulator with zero UUID,
CAN ID 42, 4 V per cell, cell 2 balancing, 23 and 24 °C probes, 75% charge
and 95% health where provided. The 6.00 samples have a 28 °C IC input and
a constant zero health slot. The 6.02 and 6.05 samples use opaque final
bytes 0 and 1. The 6.06
samples use data version 0 and the firmware label `Charging`. The emulator
stopped before transmission. These fixtures cover encoding only.

## Accepted identity audit

| Fixture                | Upstream source                                                         | Exact compatibility entry                                               |
| ---------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `vbms-firmware-6.00`   | `vendor/vesc_bms_fw/commands.c`                                         | version 6.00 and `HW_TYPE_VESC_BMS` (`1`)                               |
| `vbms32-firmware-6.06` | `vendor/vesc_express` commit `a9f496c48107ae507b2303157683843f3bbf236c` | hardware name `VBMS32`, version 6.06, and `HW_TYPE_CUSTOM_MODULE` (`2`) |

The VBMS32 vector follows `main/commands.c`: command and version, terminated
`HW_NAME`, six deterministic eFuse-MAC bytes plus six zero UUID bytes, pairing
and test markers, custom-module type and configuration count, four capability
bytes, an empty terminated firmware name, and a four-byte deterministic fixture
CRC. The UUID and CRC are test data, not a physical device capture.

At the pinned 6.06 revision, `main/commands.c` routes
`COMM_BMS_GET_VALUES` to `main/bms.c`. Its field order and encoders match the
retained legacy and extended values fixtures; VESC Tool owns decoding of the
optional data-version and status tail.

## Standalone configuration fixtures

`configuration.json` embeds the exact compressed slot-0 schema from
`vesc_bms_fw` revision `36cedd7fb53b4026e70d8f43ff3b212514a363de` and the VBMS32
6.06 revision above. For each schema, compile the upstream `confparser.c`
and `buffer.c` with a host C compiler and the corresponding defaults and field
types. The defaults come from the firmware initializer. Stock current and write
examples differ in CAN status rate. VBMS32 examples differ in the Bluetooth
name. The value bytes include the wire signature, and `5f` is the acknowledgement
emitted by both command handlers. The mock's groups and editor metadata come
from the embedded XML, and its typed values come from the encoded fixture bytes.

[ENNOID configuration](ennoid-configuration.json) uses the same pinned images
as [ENNOID telemetry](#ennoid-telemetry). Each release produced identical
slot-zero configuration vectors across its listed models. In Unicorn 2.1.4
(Cortex-M4), assemble command 92 in 400-byte chunks, read defaults with 94,
set the ID to 42 via 95 and read current via 93. Enable the buzzer for the
write example. Values include the signature and omit the command and slot.
The firmware emits a single-byte acknowledgement. The emulator supplies
temporary RAM and skips peripheral, flash and transport calls. The vectors
verify the in-memory configuration path only.

## VESC Express 7.00 audit boundary

The offline checkout was inspected at
`9b8370ddfcfa8793256d718f9d1908a513f04fee` (firmware 7.00). Its identity remains
a custom-module layout and its BMS dispatcher remains present, but the version
changed and the custom-configuration count can now be extended dynamically.
There is no retained physical 7.00 VBMS32 capture or cross-platform conformance
result. Float View therefore rejects VBMS32 7.00 as a BMS candidate.

Accepting it requires a new immutable identity and values audit, mirrored native
tests, canonical conformance, documentation update, and physical Apple/Android
checkpoint. Structural decoder acceptance alone is not compatibility approval.
