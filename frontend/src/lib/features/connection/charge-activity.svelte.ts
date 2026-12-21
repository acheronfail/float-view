import type { ActiveConnection } from '$lib/backend/contract';
import { ChargeCycles, chargeSignals } from './charging';

export type ChargeActivity = 'Charging' | 'Balancing' | 'Charge cycling' | null;

// VBMS32 disables balancing for two seconds to measure cells. Allow one more
// poll, but never bridge a lost source or a switch to another controller.
function holdActivity(source: () => string | null, active: () => boolean) {
  const key = $derived(source());
  const on = $derived(active());
  let held = $state<string | null>(null);
  $effect.pre(() => {
    if (!key || on || key !== held) {
      held = on ? key : null;
      return;
    }
    const timeout = setTimeout(() => (held = null), 3000);
    return () => clearTimeout(timeout);
  });
  return () => key !== null && (on || key === held);
}

export function chargeActivity(connection: () => ActiveConnection | null | undefined, now: () => number) {
  const board = $derived(connection());
  const sample = $derived(board?.latestSample);
  const controller = $derived(board?.controllerConnection);
  const key = $derived(
    board?.state === 'ready' && sample?.packageState !== 'running' && sample?.rideState !== 'riding'
      ? JSON.stringify([board.deviceId, controller?.kind === 'can' ? controller.canId : controller?.kind])
      : null
  );
  const signals = $derived(chargeSignals(board, now()));
  const route = $derived(board?.bms.connection);
  const bmsKey = $derived(
    key && route && signals.bmsCharging !== null ? key + '/' + (route.kind === 'can' ? route.canId : route.kind) : null
  );
  const cycles = new ChargeCycles();
  // Consume each observation even when a higher-priority warning owns the header.
  const activity = $state({ cycling: false });
  $effect.pre(() => {
    activity.cycling = cycles.observe(bmsKey, signals.snapshot, now());
  });
  const refloatCharging = holdActivity(
    () => (signals.refloat == null ? null : key),
    () => signals.refloat === true
  );
  const bmsCharging = holdActivity(
    () => bmsKey,
    () => signals.bmsCharging === true
  );
  const cellsBalancing = holdActivity(
    () => bmsKey,
    () => signals.balancing === true
  );

  return {
    get signals() {
      return signals;
    },
    get label(): ChargeActivity {
      if (activity.cycling && bmsKey) return 'Charge cycling';
      return cellsBalancing() ? 'Balancing' : refloatCharging() || bmsCharging() ? 'Charging' : null;
    },
  };
}
