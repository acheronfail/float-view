# Design

## Context

The connection coordinator already classifies direct BMS connections before starting any board work. VESC Tool uses custom configuration slot `0` to expose the full firmware schema. Float View's existing Refloat overlay and editor provide the interaction pattern for both devices. [VESC Tool editor](../../../../vendor/vesc_tool/mobile/ConfigPageCustom.qml) · [Float View editor](../../../../frontend/src/lib/features/connection/RefloatConfigurationEditor.svelte)

## Decisions

### Firmware compatibility

Check the existing direct BMS identity and advertised slot before offering the action. Fetch the compressed schema from the BMS on first open in the connection generation. Use bounded decompression, XML validation, SHA-256 of the expanded XML, and the wire signature to check the exact pair before reading values. Compile the expected identities and signatures into shared Rust and keep the checked source bytes in conformance fixtures. The device remains the source of the live schema, including field descriptions and groups.

| Firmware identity | Upstream source | Serialized fields | Wire signature |
| --- | --- | --- | --- |
| Stock `HW_TYPE_VESC_BMS` 6.00 | `vesc_bms_fw` `36cedd7fb53b4026e70d8f43ff3b212514a363de` | 31 | `0x6d9cb93c` |
| `VBMS32`, `HW_TYPE_CUSTOM_MODULE`, 6.06 | `vesc_express` `a9f496c48107ae507b2303157683843f3bbf236c` | 54 | `0x3102e6f7` |

Both source revisions are available locally. The 6.06 revision is the one referenced by the existing VBMS32 telemetry fixture. The VESC Express checkout is 6.05, whose embedded serialization order contains `v_charge_detect` with no matching field definition. Use the audited 6.06 revision for fixtures and leave the submodule checkout alone. [Stock embedded schema](../../../../vendor/vesc_bms_fw/config/confxml.c) · [VBMS32 6.06 embedded schema](https://github.com/vedderb/vesc_express/blob/a9f496c48107ae507b2303157683843f3bbf236c/main/hwconf/vesc/vbms32/vbms32_confxml.c) · [Existing fixture provenance](../../../../conformance/physical-checkpoints/2026-08-06-thor301-vbms32.md)

### Shared backend and contract

Use a connection-scoped BMS configuration lifecycle in the shared Rust coordinator and submit commands 92–95 through the existing VESC scheduler. Reuse the custom-configuration envelopes, chunk assembly, bounded `ConfigParams` parsing, and value codecs where they work for both families. Keep request completion tied to the BMS operation, active generation, and echoed index and offset where present. Use the normal scheduler deadlines and cancel outstanding configuration state on generation change.

Project the normalized schema through the existing bounded schema paging pattern. Both source schemas use VESC's automatic 32-bit float encoding. The Rust wire codec understands it, while the Refloat schema-record encoder rejects it. The shared loopback path can use the normalized Rust schema directly. Preserve firmware string lengths in the shared field metadata and check wire byte lengths against the actual firmware string buffers. Reuse the existing handling of `::sep::` for headings in VBMS32 groups.

Publish only summary state in the snapshot. Explicit reads return every value as a regular typed field, including Wi-Fi credentials and the Bluetooth PIN, through the existing authenticated API. Keep values and drafts in the active configuration lifecycle. The existing native transport bridges carry the requests and results for both hosts.

### Editor and write semantics

Use one full-screen configuration overlay for both standalone BMS entry points. Extract the reusable parts of the Refloat editor so both devices use the same layout, section selector, search, field controls, help, defaults, error presentation, and write comparison dialog. Supply the BMS title and data through its configuration controller. Keep the Refloat workflows for saved drafts and Remote Tilt in their current caller.

Load current values on open. **Read current** and **Read defaults** reuse the existing draft and field behavior, including using an individual field's default. All serialized fields are visible and editable using the same schema-derived bounds and type controls. Any search or section choice only changes which fields are currently in view.

**Write configuration** opens the existing diff and confirmation dialog. **Write and verify** sends every field in `SerOrder`. Check active generation, schema identity, editor revision, payload structure, and firmware editor and wire limits. Preserve valid device-returned values for unchanged fields. Any schema field can be submitted under the same rules. After the acknowledgement, reread current values through the scheduler and compare them with the encoded draft at wire precision. Show the values returned by firmware and any differences so the user can see what the BMS applied.

## Risks and Trade-offs

- Firmware can normalize values after a write. Present differences from the submitted configuration alongside the observed values.
- Communications changes can interrupt the BLE link. A missing acknowledgement or readback after transmission leaves the result unconfirmed. An explicit reconnect and **Read current** can recover the actual configuration.
- The earlier VBMS32 hardware checkpoint covered CAN-routed telemetry. Direct BLE schema transfer, acknowledgement, persistence, and restoration need their own hardware verification for the admitted firmware paths.
