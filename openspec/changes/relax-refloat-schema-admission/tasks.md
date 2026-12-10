# Tasks

## 1. Compatibility and public read fallback

- [x] 1.1 Extend the existing compatibility decision with candidate/validated public reads and optional verified mutation semantics. Preserve all audited mappings, VESC admission and beta2/beta3 capabilities; use actual bounded observed identities and existing direct/CAN generation ownership. Add independent INFO/core probe fixtures and negative tests before enabling fallback; document the decision and retained mappings alongside their owner.
- [x] 1.2 Implement the single bounded public command-33 core probe and fixed optional groups. Pin masks/encodings/timeouts, require exact extent/echo/finite values, and establish support before readiness or saved activation. Preserve numeric logging with unknown categorical state; isolate optional group failures and keep unavailable alerts/faults null without synthetic clears. Exercise cancellation, reconnect, no response and unsupported protocols without undocumented probes.
- [x] 1.3 Qualify limited configuration writes, idle Tune apply and lighting independently. Enforce the feature boundary at admission and immediate submission, including queued requests, shutdown and flywheel disable. Preserve audited safety, readback and timeout behavior.

## 2. Shared schema profiles and exact identity

- [x] 2.1 Compute the cosmetic admission key in the existing bounded XML validation pass. Independently derive keys from pinned sources; positive label/help cases and negative protected properties, grouping, ignored properties, malformed/nested text and identical-CRC cases must define the boundary. Keep the full fingerprint and value encoding unchanged; document the protected-byte rule beside the codec/profile constants.
- [x] 2.2 Select shared audited write and Tune profiles through the compatibility owner, and admit runtime configuration reads for usable identities. Delete the non-legacy configuration fingerprint catalogue; retain only INFO `1.0` identity exceptions. Own actual version/full-fingerprint strings, preserve current/default mode rules, and keep configuration rejection local to that feature. Verify known/limited/legacy selection and local schema failure with focused service tests.
- [x] 2.3 Revalidate cached raw bytes through the same path with existing exact keys/integrity and bounded refetch. Verify missing/zero/changed CRC, corrupt/incompatible entries, fresh generation/current reads, exact draft identities and audited Tune-family namespaces and supported saved session/Tune/archive preservation without migrations or identity rewrites.

## 3. Contract, UI and consumers

- [x] 3.1 Add the small live support summary, alert-history availability, authoritative riding-Tune capability and `unverifiedFirmware` write-block reason to the contract, shared projection, client/mock and both host integrations together. Verify null/loading/ready/reconnect/BMS states, complete monotonic snapshots and request-scoped bulk values; introduce no new host authority, persisted badge or native ABI entry point.
- [x] 3.2 Replace frontend version eligibility with backend facts. Present limited compatibility without blocking connecting/recording; show unavailable board changes/configuration/alerts accurately, preserve failed-protocol recovery with verified-release guidance, and test pointer, non-primary and keyboard activation once.

## Per-feature fallback

- [x] Read validated runtime schemas independently of audited write admission and cover the full bounded release corpus.
- [x] Qualify limited lighting by its own zero-mask status reply, with generation, route, VESC access and normal mode checks.
- [x] Qualify limited configuration writes by the 1.3 wire family and independent fresh IMU evidence, with idle-only Tune apply and signed readback.
- [x] Verify feature isolation, including direct and CAN traffic, mock and frontend availability.

## Patch-family compatibility and Board actions notice

- [x] Extend verified protocol selection to prerelease patches within supported minors, preserving known protocol differences, the reported identity and independent schema/Tune checks.
- [x] Use the published 1.3.2-beta1 schema for verified writes and cover full patch admission and genuine limited fallback across direct and CAN simulation.
- [x] Move the limited-support explanation into Board actions and verify warning, touch, keyboard and reconnect presentation.

## 4. Evidence and completion

- [x] 4.1 Extend existing independent direct/CAN conformance with unknown 1.4.x prerelease and stable identities, usable/unusable public reads, optional feature isolation and independent lighting and configuration mutation assertions. Verify retained beta2/beta3 capabilities after existing stable admission. Reuse source fixtures and small variations; add payloads only for new bytes/semantics and retain supported-data fixtures.
- [ ] 4.2 Run focused affected Rust crates/consumers, warnings-denied Clippy and formatting, frontend checks and relevant browser tests, TypeScript fixture checks, direct/mock contract conformance and affected Apple/Android boundary checks. Select and record any required physical interoperability checkpoint separately from synthetic future-version evidence, preserving local raw evidence and safe restoration. Fix failures caused by the change and record actual coverage/limits.
- [ ] 4.3 Review the final scope for one compatibility owner, bounded public reads, no unqualified mutations, exact observed identity and no beta retirement, duplicate registry, schema migration or storage/archive format change. Update brief procedures/source comments, reconcile tasks/specs, validate affected canonical specs, confirm readiness for spec sync after implementation and required checks complete.

## Verification

- The 58 tagged releases contain 38 distinct schemas. All 58 source schemas and independently encoded defaults pass the production bounded parser and signed value decoder, including the three schemas above the previous limit. The corpus tracks INFO, command 33, lighting and IMU timeout source evidence separately from schema compatibility.
- The corpus confirms 30 tags use legacy lighting command 202 and 28 use modern command 20. Both families keep the zero-mask status read and the LED/headlight bit assignments.
- The published 1.3.2-beta1 schema agrees with its ELF and tagged source. It uses the 1.3.1 wire signature with different limits. Verified direct and CAN cases confirm exact identity, IMU alert history, fatal-error clear, guarded writes and Tune readback on 1.3.2-beta1 and a 1.3.1-beta4 identity using the shared fixture.
- All 28 direct/CAN compatibility cases passed, including limited feature isolation, reconnect and rejected writes. The affected Rust and Apple FFI/Android JNI tests, warnings-denied Clippy, frontend build/checks and 43 focused tests, TypeScript/fixture checks, canonical direct and mock conformance, Chromium touch/keyboard and OpenSpec change validation passed. Affected canonical specs retain their existing editorial warnings.

## Remaining checkpoints

- Run the native app against a physical 1.3.2-beta1 board. Confirm discovery, advancing telemetry and recording, available fault history, schema/current/default reads, lighting toggle and restoration, guarded configuration write and Tune readback, restoration of original settings, and independent authority after reconnect. No connected board was available for this checkpoint.
- Run the WebKit browser case on a host with its matching ICU runtime. The updated test passed in Chromium, and WebKit could not launch because `libicudata.so.76` was missing. Native Swift and Android host suites need their platform toolchains.
- Keep this change active until the remaining checks are complete. Then sync the deltas, validate the affected canonical specs and archive the change.
