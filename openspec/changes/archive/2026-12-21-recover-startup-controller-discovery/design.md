# Design

## Context

The shared coordinator serializes direct and forwarded reads for all connection entry points. A gateway can take several seconds to scan, yet miss a low CAN ID that becomes available partway through the scan.

## Goals / Non-Goals

Recover from missing motor responses without delaying healthy connections. Preserve learned hint fallback, configured authority, route proof, active ride identity and standalone BMS admission. Keep native host code and Bluetooth setup limits unchanged.

## Decisions

- Let controller discovery start one fresh enumeration before publishing an empty result. Discard partial nodes so the BMS inventory describes the successful scan. Preserve identity expectations and advance probe generations.
- A configured route skips enumeration. Repeat only a silent firmware read, using the existing per-probe timeout for spacing. Distinguish failed route proof and resource errors from silence.
- End the transport setup timer on notification readiness. The coordinator owns one monotonic identification deadline. On expiry it cancels outstanding work and reports a discovery failure. Transport setup, link loss, stalled BLE writes and the outer reconnect limit retain their independent policies.
- Suspend the identification timer while waiting for a choice and resume the unused duration only after a valid selection. This avoids timing out the user or giving every probe another full window.
- Space the starts of the two inventory scans by at least two seconds using the existing one-shot timer mechanism. A slow first scan already provides that time. A fixed sleep after every scan would unnecessarily delay recovery on the observed gateway.

## Risks / Trade-offs

A genuinely missing controller takes longer to report. Limit added work to the startup window, then preserve normal manual retry. A real cold start can exceed this window. Verify timing separately on the affected hardware.

## Migration Plan

No data migration. Reverting the shared policy restores immediate failure after the first scan.
