## 1. Independent cell indication

- [x] 1.1 Project and test fresh above-profile cell evidence independently of controller warnings through the shared server, mock and contract.

## 2. Automatic presentation

- [x] 2.1 Select coherent voltage and charging measurements, preserve raw diagnostics and identify simultaneous alerts.
- [x] 2.2 Detect recurring interruptions from bounded fresh observations and test resets.

## 3. Verification

- [x] 3.1 Verify shared service, host consumers, conformance, frontend and rendered views. Record evidence and validate specs.

## Evidence

- 828 frontend tests passed. Svelte checks, lint, formatting and the production build passed.
- Shared service, transport, loopback, host owner, Apple FFI and Android JNI tests passed. Loopback tests used local socket access. Rust formatting and warnings-denied Clippy passed.
- Mock and direct conformance, TypeScript and fixture checks passed. Six Chromium and WebKit cases covered battery warnings, live electrical readings and BMS access. The warning scenario includes concurrent cell and controller indications, charge cycling and a firmware fault.
- Local replay of 2,602 recorded BMS observations selected the coherent pack and detected intermittent charging only in the late charging interval. Replay uses recorded status transitions and cannot identify the physical cause.
- Strict change and canonical spec checks passed. No settings, host bindings, storage formats or firmware commands changed.
