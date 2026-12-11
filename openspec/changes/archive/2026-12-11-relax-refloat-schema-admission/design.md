# Design

## Context

Beta3 already shares beta2's telemetry/control profiles and verified identical fixture bytes. Admission still uses an exact release catalogue; configuration service independently holds 12 exact-version/full-fingerprint rows, and the frontend repeats riding-Tune version eligibility. These copies turn a packaging change into unnecessary maintenance and make retiring betas remove access from otherwise compatible boards.

The offline upstream sources provide a useful boundary. `vendor/refloat/doc/commands/INFO.md` describes independently versioned INFO; its current capability bits describe hardware/recorder presence, not operation compatibility. Public `REALTIME_DATA` command 33 is documented in `vendor/refloat/doc/commands/`, whereas commands 31/32 are internal and commands 35/36 are explicitly unstable. A correctly shaped response establishes a usable read exchange under documented semantics, not proof that future writes or controls have unchanged meaning.

## Goals and limits

Permit compatible unknown Refloat versions to connect, display observations and record rides without a new app release. Preserve existing audited functionality, including betas. Keep one backend compatibility decision, shared protocol/schema profiles and small public availability facts. Acknowledge that an unknown release can change units or behavior without changing packet shape; limited support is a bounded compatibility attempt, not certification of all future firmware.

Do not broaden VESC admission, invent capability negotiation, probe undocumented commands, authorize arbitrary unknown-firmware mutations or add a schema migration framework. An explicit upstream operation/API compatibility contract could later authorize more features independently of release labels; it is neither assumed nor required here.

## Decisions

### 1. One compatibility owner, two levels of usable support

Extend the existing compatibility owner rather than introducing another registry. Its generation-scoped decision contains a read profile and optional verified mutation/control semantics. Stable and prerelease patches in supported minors select the same existing family profiles. Keep the 1.3.1 IMU-timeout boundary and the source-proven legacy lighting command on 1.2.0-beta1 through beta3. A prerelease suffix starts with an ASCII letter and retains the existing bounded INFO representation. Preserve the exact numeric stable suffix normalization. A valid unknown Refloat identity can select a candidate public read profile, promoted to limited support only after the probe below. Do not attach a fake stable control profile and rely on frontend flags to make it safe.

Keep current VESC 6.02/6.05/6.06/7.00 identity, route, test-build and hardware checks. Unknown VESC versions remain blocked before fallback. Existing legacy INFO `1.0` and internal 31/32 protocols remain available only through audited mappings. For the fallback require the exact bounded package name `Refloat`, recognized INFO v2 layout, valid echoed flags, supported tick-rate interpretation and complete bounded version/suffix. Unknown capability bits in the fixed INFO v2 bitfield grant no permission and do not by themselves invalidate the known read interface; unknown response layouts or request-flag encodings still fail. Preserve observed identity, including suffix, using existing bounded storage forms; never relabel beta4 or 1.4.0 as beta3. Existing audited numeric patch-suffix handling is not permission to strip arbitrary suffixes.

Use the existing serialized scheduler and verified direct/CAN route. Make one bounded command-33 core probe with the documented float32 flag and a fixed known mask for state, speed and pack voltage, using the existing request timeout and generation cancellation. Require exact echoed flags/masks, expected extent, valid tick interpretation and finite numeric values. No scan across command IDs or encodings, parallel discovery lane or retry loop. No `ready`, saved session activation or durable samples before a usable response. A valid response establishes limited support; failed identification/probe uses existing actionable failure.

### 2. Reads degrade by feature; unavailable status stays unknown

Core polling continues through the proven public profile. Optional command-33 numeric groups can be requested with fixed known masks and exact validation; a failing optional group is disabled for that generation without revoking the core. Use two optional groups: remaining documented numeric mask-1 fields (bits 7–11 and 13–30), and non-GNSS slow mask-2 fields (bits 0–8). Do not request reserved bits, recorder flags or GNSS in this fallback. Attempt each group at most once during discovery, then poll only proven groups; fast polling includes the core fields so core freshness is preserved. Do not progressively guess layouts. Unknown categorical values or newly used reserved state bits become existing `unknown`/null fields without invalidating independent finite observations. Existing strict audited decoders remain unchanged.

Do not probe commands 10 or 31/32 on unknown releases. The limited active-only command-35 exchange is scoped to configuration safety. Consequently active firmware faults, fatal state, IMU-timeout state and alert history are unavailable unless supplied by a separately verified profile; do not fabricate inactive/clear observations or history. A stop-condition code is not current timeout evidence. Unknown package/ride state cannot drive riding-time accumulation, derived status or safety authorization; usable numeric samples can still be recorded. Bounded app-local data operations remain available under their existing rules.

A supported schema adds configuration reads independently. Failure of schema discovery, an optional numeric group or alert availability cannot tear down established core telemetry. Existing freshness, timeout, route and reconnect rules still apply; reconnect re-establishes evidence instead of inheriting prior permission. This change requires no persisted compatibility badge or reinterpretation of old sessions.

### 3. Qualify lighting and configuration writes separately

After validated public telemetry, issue one zero-mask status request for modern lighting command 20 on the selected route. Require the exact lighting reply before exposing the toggles. Legacy command 202 remains selected through audited profiles. Recheck route, generation, VESC write access, and fresh normal mode before submitting a limited lighting change. Set only the requested bit and confirm the returned state. Package, flywheel, shutdown, wheel diameter, remote tilt and other mutations retain audited gates.

Limited configuration writes require the recognized 1.3 custom configuration wire signature and a complete signed current read. The board’s own schema governs allowed values. Use the Refloat 1.x release line from 1.3.1-beta1 as independent evidence that the IMU timeout bit exists. Require fresh inactive state from the exact command-35 active-only exchange. A zero alert mask is ambiguous on earlier firmware. Discard history from this exchange. Require fresh normal mode, idle/ready state, exact schema identity and current revision at admission and recheck runtime safety at device submission. Confirm command 95 by complete command-93 readback. Limited Tune apply follows the same idle-only policy.

### 4. Shared schema admission, exact observed identity

After existing bounded decompression and full XML validation, compute SHA-256 of expanded XML with only inner contents of text-only `ConfigParams/Params/<parameter>/longName` and `description` leaves replaced by empty bytes. Escaped text and CDATA are text; actual child elements in these leaves are rejected. Preserve tags, attributes and every other byte, including whitespace, comments, ordering, constraints, defaults, units, enums, grouping and unmodeled properties such as `maxLen`. Use the existing XML reader's stack/byte positions, not regular expressions or a general canonicalizer. A wire CRC alone never grants admission.

Compatibility owns the audited schema catalogue and legacy INFO identity resolution. A validated runtime schema with a concrete observed version is readable; current or default values require complete, signature-checked decoding, and current reads require fresh normal mode on limited connections. Verified-family writes continue to require validated schema profile and signature matched within that minor, including the published 1.3.2-beta1 schema with its own limits. Other valid schemas retain read access. Limited writes use the separately qualified protocol described above. Keep legacy full-fingerprint resolution for ambiguous INFO 1.0 identities.

Schema identity owns actual observed/resolved version and full fingerprint strings. Keep the full-fingerprint algorithm, value wire signature and exact tuple used by public configuration results, drafts, revisions and complete write/readback; saved Tunes retain their separate audited family policy. Cosmetic variants have different full identities: no automatic conversion or cross-minor Tune apply. Preserve stable-minor Tune sharing across already audited schemas from `refloat-patch-tune-compatibility`; cosmetic profile matching does not add further Tune schema equivalence. A limited connection can apply a compatible Tune under the same match, mode and verified readback rules. Existing Tune version and fingerprint compatibility still apply.

Use one validation/admission path for downloads and cached raw XML. Retain existing exact firmware/hardware/package/index/nonzero-CRC cache identity and integrity envelope. Recompute full fingerprint, profile key and signature on a hit; never cache authority to write. Zero/missing/changed CRC or incompatible/corrupt bytes use the bounded fetch path. Upstream `main_calc_hw_crc` includes custom-configuration XML (`vendor/bldc/main.c`), so changed XML invalidates that identity. No storage marker/archive migration or serialized profile key is needed.

### 5. Minimal authoritative contract and frontend behavior

Add live `ActiveConnection.refloatSupport`, null before a decision and for BMS, otherwise `{ mode: 'verified' | 'limited', alertHistorySupported: boolean }`. Publish the decision atomically with readiness and feature availability in complete monotonic snapshots. Reconnect clears it. This is a protocol support level, separate from VESC access metadata, and is not saved into sessions or archives.

Reuse existing control availability/writability and configuration status/current/default-loaded fields. Add `ridingTuneApplySupported` to the small configuration summary, projected from backend policy; it reflects verified riding support and controller access and does not replace runtime mutation guards. Add closed configuration write-block reason `unverifiedFirmware` when configuration is readable but mutation semantics are unverified. Earlier discovery/loading/unavailable reasons retain their priority. Remove frontend `refloat-tune-policy.ts` and its release list; frontend requests and presentation consume these authoritative facts.

A ready limited connection styles the three-dot Board actions trigger in the warning colour and gives it an accessible description. The explanation lives inside the dismissible Board actions surface and takes no space on Live View. Configuration and alerts present their actual availability. Do not require a firmware update or repeat a confirmation at each connection. Reserve the existing failed-connection recovery dialog for unusable protocols; its offline release list describes supported patch families, including prereleases. Keep native pointer/keyboard semantics and avoid command IDs in product copy.

Update contract, client/mock, shared projection, both host integrations and canonical cases together. Existing coarse C/JNI JSON boundaries should need no new native symbols. Bulk schema/values remain request-scoped; no generic permission matrix or host-owned compatibility decision is introduced.

### 6. Keep maintenance proportional to changed behavior

The supported minor selects shared profiles for identities such as 1.3.1-beta4 and 1.3.2-beta1. Releases such as 1.4.2 or 1.4.0-beta1 first try the public limited path. Keep source evidence for audited releases and add profile exceptions only for proven differences.

Extend the existing source-fixture generator/manifest with independently computed schema keys. Preserve verified byte reuse, source provenance and frozen supported-data fixtures. Represent hypothetical future identities and cosmetic variants as small bounded fixture transformations; do not copy full datasets or import production admission into the oracle. No generic overlay framework, release range or parallel registry is needed.

## Verification and rollout

Cover direct/CAN positive unknown identities, malformed/unsupported INFO and core responses, optional failure isolation, unknown status, no premature session activation, reconnect/generation cancellation and every mutation entry/dispatch path. Prove only qualified lighting and configuration writes and zero prohibited frames, stale UI or queued requests. Keep exact beta2/beta3 controls and data access alongside audited stable 1.3.1. Cover cosmetic schema positives and protected-property negatives (including same CRC), cache lifecycle, current/default mode restrictions and unchanged Tune identity.

Run focused affected Rust and frontend checks, direct/mock contract conformance, relevant browser interactions and both native boundary consumers. Preserve old supported sessions/Tunes/archives. Synthetic future-version fixtures prove the fallback rules, not actual unreleased-firmware interoperability. Any physical checkpoint is selected for changed interoperability/host behavior that software cannot establish, using local evidence and safe restoration; do not make nonexistent future firmware a completion prerequisite.

## Risks and rollout

- A future release can retain a packet shape while changing meaning. Restrict each fallback capability to the specified wire exchange and label its support level.
- Invalid runtime schemas and signed values fail independently of telemetry; configuration write availability reflects the separately checked protocol and runtime state.
- Removing the frontend version list changes a public projection. Land contract/client/mock/shared/host changes together and verify complete snapshots before enabling the UI path.

There is no storage migration. Existing audited mappings are preserved throughout rollout; fallback permission is established afresh on every connection. Rolling back the application restores its prior admission behavior without rewriting supported data.
