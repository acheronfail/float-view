# Design

## Context

VBMS32 in `vendor/vesc_express/main/hwconf/vesc/vbms32/bms_main.lisp` can trigger balancing after charge and disables it for two seconds for clean readings. `vendor/vesc_bms_fw/bms_if.c` also supports independent balancing. The per-cell flags travel separately from free-form status in `vendor/bldc/bms.c`.

## Goals / Non-Goals

Stabilize charging presentation without hiding sustained high voltage. Do not infer cell health, change protection settings or reinterpret retained beep reasons as active faults.

## Decisions

Use the Rust visual gate for a two-second confirmation within a narrow profile-relative band. This covers the reported 0.1 V excursion on 84 V while retaining immediate entry above 84.21 V. A permanent margin would hide a sustained excess. Keep the existing recovery and freshness rules. Limit the exception to idle, ready samples and current or briefly interrupted charging or balancing observations.

Use one live presentation across widgets and header. Allow three seconds for the two-second measurement pause plus polling. Detailed readings remain instantaneous. Refloat checks cell overvoltage separately in `vendor/refloat/src/bms.c` and uses active pushback in `vendor/refloat/src/main.c`. Keep running indications and controller faults ahead of battery activity. The existing wire data has no independent typed BMS protection mask.

## Risks / Trade-offs

The band and duration are UI choices, not verified pack limits. Exercise the reported voltage sequence, sustained excursions, ride transitions, gaps and recovery with deterministic samples. Clear activity on lost evidence. No migration is required.
