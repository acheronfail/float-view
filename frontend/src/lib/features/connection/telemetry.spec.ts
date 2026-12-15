import { describe, expect, it } from 'vitest';
import {
  extensionTelemetry,
  currentTelemetryFields,
  realtimeSampleTime,
  slowTelemetryAge,
  telemetryFlag,
  telemetryState,
} from './telemetry';

describe('telemetry presentation', () => {
  it('renders unavailable values explicitly and humanizes stable states', () => {
    expect(telemetryState(null)).toBe('Unavailable');
    expect(telemetryState('switchHalf')).toBe('Switch Half');
    expect(telemetryFlag(undefined)).toBe('Unavailable');
    expect(telemetryFlag(true)).toBe('Active');
    expect(telemetryFlag(false)).toBe('Inactive');
  });

  it('shows realtime observations in local 24-hour time with milliseconds', () => {
    const local = new Date(2026, 6, 30, 0, 3, 4, 5);
    expect(realtimeSampleTime(local.toISOString())).toBe('00:03:04.005');
    local.setHours(18, 43, 59, 123);
    expect(realtimeSampleTime(local.toISOString())).toBe('18:43:59.123');
    expect(realtimeSampleTime('invalid')).toBe('Unavailable');
    expect(realtimeSampleTime(undefined)).toBe('Unavailable');
  });

  it('ages the same slow observation against the current clock', () => {
    const slow = '2026-07-30T10:00:00.000Z';
    const observed = Date.parse(slow);
    expect(slowTelemetryAge(slow, observed)).toBe('0 ms old');
    expect(slowTelemetryAge(slow, observed + 250)).toBe('250 ms old');
    expect(slowTelemetryAge(slow, observed + 2_500)).toBe('2.5 s old');
    expect(slowTelemetryAge(slow, observed - 1)).toBe('Unavailable');
    expect(slowTelemetryAge(null, observed)).toBe('Unavailable');
    expect(slowTelemetryAge('invalid', observed)).toBe('Unavailable');
  });

  it('sorts bounded negotiated extensions and retains raw numeric values', () => {
    const sample = {
      extensions: { 'future.z': 7, 'future.a': -1.25 },
    };
    expect(extensionTelemetry(sample)).toEqual([
      ['future.a', '-1.25'],
      ['future.z', '7'],
    ]);
  });

  it('keeps every raw current source distinct without utilization', () => {
    expect(currentTelemetryFields).toEqual([
      { key: 'motorCurrentA', label: 'Actual motor current' },
      { key: 'directionalMotorCurrentA', label: 'Directional motor current' },
      { key: 'filteredMotorCurrentA', label: 'Filtered motor current' },
      { key: 'batteryCurrentA', label: 'Battery current' },
      { key: 'requestedBalanceCurrentA', label: 'Requested balance current' },
      { key: 'boosterCurrentA', label: 'Booster current' },
      { key: 'fieldWeakeningCurrentA', label: 'Field-weakening current' },
    ]);
    expect(currentTelemetryFields.some((field) => field.label.includes('utilization'))).toBe(false);
  });
});
