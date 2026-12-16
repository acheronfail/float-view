import { describe, expect, it } from 'vitest';
import { buildChartTooltipEntries, formatChartElapsedTime, rideTimeClock } from './chart-tooltip';
import { sessionChartGroups } from './session-fields';

describe('chart tooltip elapsed time', () => {
  it('holds ride time steady outside riding intervals', () => {
    const rideTimeAt = rideTimeClock([
      [30_000, 150_000],
      [480_000, 720_000],
    ]);
    expect([0, 90_000, 150_000, 450_000, 600_000, 800_000].map(rideTimeAt)).toEqual([
      0, 60_000, 120_000, 120_000, 240_000, 360_000,
    ]);
    expect(rideTimeClock([])(30_000)).toBe(0);
  });

  it('distinguishes adjacent milliseconds at subsecond zoom without rounding into the next minute', () => {
    expect(formatChartElapsedTime(59_999, 1)).toBe('59.999s');
    expect(formatChartElapsedTime(60_000, 1)).toBe('1m');
    expect(formatChartElapsedTime(18_874_031, 1)).toBe('5h 14m 34.031s');
    expect(formatChartElapsedTime(18_874_032, 1)).toBe('5h 14m 34.032s');
  });

  it.each([
    [0, '0s'],
    [300, '0.3s'],
    [50_000, '50s'],
    [60_000, '1m'],
    [60_300, '1m 0.3s'],
    [3_600_000, '1h'],
    [3_601_000, '1h 1s'],
    [3_660_000, '1h 1m'],
    [8_368_300, '2h 19m 28.3s'],
    [59_960, '1m'],
    [3_599_960, '1h'],
    [90_000_000, '25h'],
  ])('formats %i ms as %s', (elapsedMs, expected) => {
    expect(formatChartElapsedTime(elapsedMs)).toBe(expected);
  });
});

describe('chart tooltip entries', () => {
  it('combines visible lines at one elapsed x-position', () => {
    const chartGroup = sessionChartGroups([{ name: 'controllerTempC' }, { name: 'motorTempC' }])[0]!;
    const entries = buildChartTooltipEntries(
      chartGroup,
      {
        controllerTempC: {
          elapsedMs: [0, 5, 10],
          sequence: [0, 1, 2],
          values: [30, 31, 32],
          generations: [0, 0, 0],
        },
        motorTempC: {
          elapsedMs: [0, 10],
          sequence: [0, 1],
          values: [28, 31],
          generations: [0, 0],
        },
      },
      new Set<string>(),
      5,
      { min: 20, max: 40 },
      { width: 320, height: 96, viewport: { startElapsedMs: 0, endElapsedMs: 10 } }
    );

    expect(entries.map((entry) => entry.field.name)).toEqual(['controllerTempC', 'motorTempC']);
    expect(entries.map((entry) => entry.point.x)).toEqual([160, 160]);
    expect(entries.map((entry) => entry.point.interpolated)).toEqual([false, true]);
    expect(entries.map((entry) => entry.point.value)).toEqual([31, 29.5]);
  });

  it('omits hidden or unavailable lines without changing the shared elapsed position', () => {
    const chartGroup = sessionChartGroups([{ name: 'controllerTempC' }, { name: 'motorTempC' }])[0]!;
    const entries = buildChartTooltipEntries(
      chartGroup,
      {
        controllerTempC: {
          elapsedMs: [0, 10],
          sequence: [0, 1],
          values: [30, 32],
          generations: [0, 0],
        },
      },
      new Set(['controllerTempC']),
      5,
      { min: 20, max: 40 },
      { width: 320, height: 96, viewport: { startElapsedMs: 0, endElapsedMs: 10 } }
    );

    expect(entries).toEqual([]);
  });
});
