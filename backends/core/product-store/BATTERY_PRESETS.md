# Battery preset catalog

## Add a pack

For a pack using an existing cell, edit only [battery-presets.json](src/battery-presets.json).
The service and mock read this file and derive the catalog version from its contents.
Leave archived designs, test counts and existing preset IDs alone.

1. Copy a similar row. Give it a unique, stable ID and a label that distinguishes the cell variant.
2. Check the series and parallel counts against the pack listing. Set `nominalCapacityAh` to the cell's nominal Ah multiplied by `parallelCount`. For example, two parallel 5 Ah cells give 10 Ah regardless of series count.
3. Reuse the exact `cellLabel` and choose the matching profile from [battery-profile-data.json](src/battery-profile-data.json). Use `generic-linear` only when no dedicated curve exists. For a new cell label, add its nominal Ah to the independent capacity check in [battery_presets.rs](src/battery_presets.rs).
4. Include a source link, date checked and capacity calculation in the PR description. Mention any uncertainty about variants.

To check the catalog locally from the repository root with Rust installed, run

```sh
cargo test --locked --manifest-path backends/core/Cargo.toml -p float-view-product-store --lib battery_presets
```

The [backend contract](../../../openspec/specs/backend-contract/spec.md#requirement-bounded-battery-preset-catalog) covers catalog limits, selection and overrides.

## Original sources

Research on 2026-09-30 inspected Float Hub 1.5.0 (package `com.thefloatlife.FloatHub`, version code 48), downloaded from [APKPure](https://apkpure.net/float-hub/com.thefloatlife.FloatHub/download/1.5.0). XAPK SHA-256: `4cc1e0e4c279b7e371038eaba84a57c701af42a96be8f872b738dfe7e4723db8`. Static Hermes v96 inspection found 48 preset records, 15 named cell records, and Custom. Its preset selection populates S/P/cell, capacity is cell Ah × P, and manual S/P changes select Custom. The app was not executed and publisher signing identity was not independently authenticated. Use the factual configuration evidence; do not vendor the APK, disassembly, or app implementation.

[Developer documentation](https://pev.dev/t/float-hub-documentation/2406) corroborates the preset approach but predates some APK additions. Manufacturer cross-checks include [X7 Long Range](https://fungineers.us/products/funwheel-x7-long-range), [X7S](https://fungineers.crisp.help/en/article/everything-you-need-to-know-about-the-x7s-1mzbf5l/), [Floatwheel Atom](https://floatwheel.co/index.php?product_id=9935&route=product%2Fproduct), [Z Battery Torque Pack](https://zbattery.solutions/products/torque-pack-18s2p-p42a), [Indy 18S2P](https://indyspeedcontrol.com/general-batteries/p/182pvesc), and [Chi 32.1](https://chibatterysystems.com/collections/onewheel-batteries/products/chivexrgt32-1). The latter two explicitly offer cell variants: an APK default is not proof of an installed pack's cell. The Atom manufacturer confirms 22S1P, resolving an inconsistent 2P description in the developer's controller table.

On 2026-11-30, The Board Garage’s listings confirmed 9 Ah for the 19S2P P45B and 10 Ah for the 19S2P P50B and RS50 variants. The 19S2P battery, BMS and charger combo uses the same 10 Ah RS50 pack. The FAS 30S1P listing specifies 4.5 Ah for P45B and 5 Ah for P50B. [19S2P Custom Battery Pack](https://theboardgarage.com/store/p/16xkl1qeo8egtdusri4yw4t73hfcqy) · [19S2P Combo](https://theboardgarage.com/store/p/19s2p-jlc-video-battery-pack-bms-charger-combo) · [30S1P FAS Pack](https://theboardgarage.com/store/p/30s1p-high-voltage-race-battery)

The Indy and Chi listings also confirmed cell variants beyond the original research. The XR and Pint X share an electrical setup but have separate names. The GT P42A entry covers only that variant. The researched 40S1P pack exceeds the supported series count. Older installed packs remain useful even when discontinued.
