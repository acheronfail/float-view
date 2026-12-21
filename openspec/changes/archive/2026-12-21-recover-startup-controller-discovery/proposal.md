# Proposal

## Why

A gateway can answer Bluetooth requests while its motor controller is booting. A captured startup showed a missed learned route and a BMS-only scan, followed by successful controller discovery on manual retry.

## What Changes

- Start identification after Bluetooth setup. Pause its deadline for controller selection and report a stable failure on expiry.
- Space fast CAN scans so a booting motor has time to appear.
- Keep manual and automatic connections identifying through one fresh CAN scan when the first finds no motor.
- Give a silent configured controller bounded additional firmware reads on its exact route.
- Keep successful connections immediate and preserve explicit failure, cancellation and route verification.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vesc-device-connection` defines recovery during gateway startup.
- `native-core-migration` clarifies the per-scan probe bound in shared Rust discovery.

## Impact

Replace the immediate missing-controller decision in shared Rust. No dependencies, storage format, host API or frontend changes. Transport loss handling, auto-connect eligibility, direct firmware retries and mutation policy are out of scope.
