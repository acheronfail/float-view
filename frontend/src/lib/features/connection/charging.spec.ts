import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ActiveConnection, BmsSnapshot, LiveSample } from '$lib/backend/contract';
import { bmsReadings, batteryWarningLabel } from './battery';
import { ChargeCycles, chargeSignals } from './charging';
import { liveStatus } from './live-status';
import WidgetPower from './WidgetPower.svelte';

const now = Date.parse('2026-10-10T00:00:00Z');
const connection = {
  state: 'ready',
  latestSample: { charging: false, packageState: 'ready', packVoltageV: 78 } as LiveSample,
  bms: {
    status: 'attached',
    connection: { kind: 'can', canId: 10 },
    candidates: [],
    latestSnapshot: {
      observedAt: new Date(now).toISOString(),
      status: 'CHARGING',
      inputCurrentA: 0,
      balancing: [false],
    } as BmsSnapshot,
  },
} satisfies Pick<ActiveConnection, 'state' | 'latestSample' | 'bms'>;

function withSnapshot(values: Partial<BmsSnapshot>) {
  return { ...connection, bms: { ...connection.bms, latestSnapshot: { ...connection.bms.latestSnapshot, ...values } } };
}

describe('live charging presentation', () => {
  const liveCharging = (...args: Parameters<typeof chargeSignals>) => chargeSignals(...args).charging;
  it('uses only fresh balancing flags and keeps charge evidence separate', () => {
    const active = withSnapshot({ status: 'IDLE', balancing: [false, true] });
    expect(chargeSignals(active, now)).toMatchObject({ balancing: true, charging: false });
    expect(chargeSignals(active, now + 5000).balancing).toBeNull();
    expect(chargeSignals({ ...active, state: 'reconnecting' }, now).balancing).toBeNull();
    expect(chargeSignals(withSnapshot({ status: 'BALANCING' }), now).balancing).toBe(false);
    expect(liveStatus('ready', connection.latestSample, 'Balancing').display).toBe('Balancing');
    expect(liveStatus('ready', { ...connection.latestSample, imuTimeoutActive: true }, 'Balancing').display).toBe(
      'IMU timeout'
    );
    expect(
      liveStatus(
        'ready',
        { ...connection.latestSample, packageState: 'running', setpointAdjustment: 'highVoltage' },
        'Balancing'
      ).display
    ).toContain('Pushback');
  });
  it('shows fresh VBMS charging in the header and battery despite zero Refloat and input current', () => {
    const charging = liveCharging(connection, now);
    expect(charging).toBe(true);
    expect(liveStatus('ready', connection.latestSample, charging ? 'Charging' : null).display).toBe('Charging');
    const { body } = render(WidgetPower, {
      props: { sample: connection.latestSample, estimate: null, activity: 'Charging' },
    });
    expect(body).toContain('Charging');
    expect(body).toContain('battery-charging-pulse');
  });
  it('expires unchanged snapshots and rejects invalid or future timestamps', () => {
    expect(liveCharging(connection, now + 4999)).toBe(true);
    expect(liveCharging(connection, now + 5000)).toBe(false);
    expect(liveCharging(connection, now - 1)).toBe(false);
    expect(liveCharging(withSnapshot({ observedAt: 'invalid' }), now)).toBe(false);
  });
  it('rejects unavailable, ambiguous, reconnecting and missing data', () => {
    for (const status of ['unavailable', 'discovering', 'ambiguous', 'not_found'] as const) {
      expect(liveCharging({ ...connection, bms: { ...connection.bms, status } }, now)).toBe(false);
    }
    expect(liveCharging({ ...connection, state: 'reconnecting' }, now)).toBe(false);
    expect(liveCharging({ ...connection, bms: { ...connection.bms, latestSnapshot: null } }, now)).toBe(false);
    expect(liveCharging({ ...connection, bms: { ...connection.bms, connection: null } }, now)).toBe(false);
    expect(liveCharging(null, now)).toBe(false);
  });
  it('requires explicit BMS charging and preserves independent Refloat charging', () => {
    for (const status of [null, 'IDLE', 'DISCHARGING', 'NOT CHARGING']) {
      expect(liveCharging(withSnapshot({ status }), now)).toBe(false);
    }
    expect(
      liveCharging({ ...connection, latestSample: { ...connection.latestSample, charging: true } }, now + 6000)
    ).toBe(true);
    expect(liveCharging({ ...connection, latestSample: null }, now)).toBe(true);
    expect(liveStatus('ready', null, 'Charging').display).toBe('Charging');
  });
  it('prioritizes faults and connection state', () => {
    expect(
      liveStatus('ready', { ...connection.latestSample, firmwareFault: 'underVoltage' }, 'Charging').display
    ).toContain('Firmware fault');
    expect(liveStatus('reconnecting', connection.latestSample, 'Charging').display).toBe('reconnecting');
  });
});

describe('automatic battery measurements', () => {
  const board = {
    ...withSnapshot({
      status: 'CHARGING | BAL',
      inputIcCurrentA: -5.11,
      totalVoltageV: 82.98,
      cellVoltagesV: Array(20).fill(4.149),
      balancing: Array(20).fill(true),
    }),
    currentLimits: null,
    batteryEstimate: { seriesCount: 20, unavailableReason: null } as ActiveConnection['batteryEstimate'],
    bmsHighCell: null,
  };
  it('uses the BMS pack and signed IC current even with zero controller and input current', () => {
    expect(chargeSignals(board, now)).toMatchObject({ charging: true, balancing: true });
    const bms = bmsReadings(board, now);
    expect(bms?.pack?.average).toBeCloseTo(4.149);
    expect(bms?.current).toBe(-5.11);
    const { body } = render(WidgetPower, {
      props: {
        sample: { ...connection.latestSample, packVoltageV: 84.04 },
        estimate: board.batteryEstimate,
        bms,
        activity: 'Charge cycling',
        warning: 'overVoltage',
      },
    });
    for (const text of [
      '82.98 V',
      '4.15 V',
      'Controller 84.04 V',
      '-5.11 A',
      'Charge cycling',
      'High controller voltage',
    ])
      expect(body).toContain(text);
  });
  it('rejects incoherent voltage and clears stale readings', () => {
    for (const cells of [[], [4.1], Array(20).fill(4), Array(20).fill(NaN), [0, ...Array(19).fill(4.36)]]) {
      expect(
        bmsReadings({ ...board, ...withSnapshot({ totalVoltageV: 82.98, cellVoltagesV: cells }) }, now)?.pack
      ).toBeNull();
    }
    expect(bmsReadings(board, now + 5000)).toBeNull();
    expect(bmsReadings({ ...board, state: 'reconnecting' }, now)).toBeNull();
    expect(
      bmsReadings(
        { ...board, batteryEstimate: { ...board.batteryEstimate, unavailableReason: 'series_mismatch' } },
        now
      )?.pack
    ).toBeNull();
  });
  it('keeps the cell indication even on total disagreement and does not mask controller or firmware faults', () => {
    const bms = bmsReadings(
      {
        ...board,
        ...withSnapshot({ totalVoltageV: 70, cellVoltagesV: [4.24, ...Array(19).fill(4)], status: 'FLT_CHG_OC | BAL' }),
        bmsHighCell: 1,
      },
      now
    );
    expect(bms?.pack).toBeNull();
    expect(bms?.charging).toBe(false);
    expect(batteryWarningLabel('overVoltage', bms)).toBe('Charge overcurrent · Cell 1 high · High controller voltage');
    const sample = { ...connection.latestSample, firmwareFault: 'overVoltage' as const, imuTimeoutActive: true };
    expect(liveStatus('ready', sample, 'Charge cycling', 'overVoltage', bms).display).toMatch(
      /Firmware fault.*IMU timeout/
    );
  });
});

describe('observed charge cycling', () => {
  function tracker() {
    const cycles = new ChargeCycles();
    return (seconds: number, status: string | null, key: string | null = 'board/10') => {
      const time = now + seconds * 1000;
      return cycles.observe(
        key,
        { ...connection.bms.latestSnapshot, observedAt: new Date(time).toISOString(), status },
        time
      );
    };
  }
  it('counts complete interruptions before activity smoothing, ignores duplicates and expires', () => {
    const observe = tracker();
    expect(observe(0, '')).toBe(false);
    expect(observe(1, 'CHARGING')).toBe(false);
    expect(observe(2, 'BAL')).toBe(false);
    expect(observe(3, 'CHARGING | BAL')).toBe(false);
    expect(observe(3, '')).toBe(false);
    expect(observe(4, 'CHARGING')).toBe(false);
    expect(observe(5, '')).toBe(false);
    expect(observe(6, 'CHARGING')).toBe(true);
    for (let i = 7; i < 21; i++) expect(observe(i, 'CHARGING')).toBe(true);
    expect(observe(21, 'CHARGING')).toBe(false);
  });
  it('does not bridge an unknown status, disconnected or switched route, gap or old interruption', () => {
    for (const reason of ['unknown', 'disconnected', 'route', 'gap', 'old']) {
      const observe = tracker();
      observe(0, 'CHARGING');
      observe(1, '');
      observe(2, 'CHARGING');
      if (reason === 'unknown') observe(3, null);
      if (reason === 'disconnected') observe(3, 'CHARGING', null);
      if (reason === 'route') observe(3, 'CHARGING', 'board/11');
      const start = reason === 'gap' ? 7 : reason === 'old' ? 32 : 4;
      if (reason === 'old') for (let i = 3; i < 32; i++) observe(i, 'CHARGING');
      observe(start, 'CHARGING');
      observe(start + 1, '');
      expect(observe(start + 2, 'CHARGING')).toBe(false);
    }
  });
});
