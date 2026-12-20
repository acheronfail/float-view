import type { ActiveConnection } from '$lib/backend/contract';
import { freshBmsSnapshot } from './bms';

export function chargeSignals(
  connection: Pick<ActiveConnection, 'state' | 'latestSample' | 'bms'> | null | undefined,
  nowMs: number
) {
  const ready = connection?.state === 'ready';
  const refloat = ready ? connection.latestSample?.charging : null;
  const bms = ready ? freshBmsSnapshot(connection.bms, nowMs) : null;
  const bmsCharging = bms ? bms.status === 'CHARGING' : null;
  return {
    refloat,
    bmsCharging,
    charging: refloat === true || bmsCharging === true,
    balancing: bms ? bms.balancing.some(Boolean) : null,
  };
}
