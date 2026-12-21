import type { ActiveConnection, BmsSnapshot } from '$lib/backend/contract';
import { BMS_MAX_AGE_MS, freshBmsSnapshot } from './bms';

export function chargeSignals(
  connection: Pick<ActiveConnection, 'state' | 'latestSample' | 'bms'> | null | undefined,
  nowMs: number
) {
  const ready = connection?.state === 'ready';
  const refloat = ready ? connection.latestSample?.charging : null;
  const bms = ready ? freshBmsSnapshot(connection.bms, nowMs) : null;
  const bmsCharging = bms ? reportsCharging(bms.status) : null;
  return {
    snapshot: bms,
    refloat,
    bmsCharging,
    charging: refloat === true || bmsCharging === true,
    balancing: bms ? bms.balancing.some(Boolean) : null,
  };
}

export function reportsCharging(status: string | null) {
  return status === 'CHARGING' || status === 'CHARGING | BAL';
}

// VBMS32 can publish zero input while its IC measures the charging current.
// Preserve polarity, including genuine zero. Never infer activity from amperage.
export function bmsMeasuredCurrent(snapshot: BmsSnapshot) {
  const current = snapshot.inputCurrentA || snapshot.inputIcCurrentA;
  return Number.isFinite(current) ? current : null;
}

// Track complete on/off/on observations before the visual activity hold.
// Repeated controller frames carry the same BMS timestamp.
export class ChargeCycles {
  private key: string | null = null;
  private last = 0;
  private charging = false;
  private stopped: number | null = null;
  private previousStop: number | null = null;
  private until = 0;

  observe(key: string | null, snapshot: BmsSnapshot | null, now: number) {
    const at = snapshot ? Date.parse(snapshot.observedAt) : NaN;
    const status = snapshot?.status ?? null;
    const on = reportsCharging(status);
    const known = on || status === '' || status === 'BAL' || status === 'IDLE';
    if (!known || !key || this.key !== key || at < this.last || at - this.last >= BMS_MAX_AGE_MS) {
      this.key = key;
      this.last = 0;
      this.charging = false;
      this.stopped = this.previousStop = null;
      this.until = 0;
    }
    if (!key || !known) return false;
    if (at > this.last) {
      if (this.charging && !on) this.stopped = at;
      if (on && this.stopped !== null) {
        if (this.previousStop !== null && at - this.previousStop <= 30_000) this.until = at + 15_000;
        this.previousStop = this.stopped;
        this.stopped = null;
      }
      this.last = at;
      this.charging = on;
    }
    return now < this.until;
  }
}
