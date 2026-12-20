import { it, expect } from 'vitest';
import { efficiency, elevationChange, timeRange } from './ride-summary';

const track = (...segments: (number | null)[][]) =>
  segments.map((segment) => segment.map((altitudeM) => ({ altitudeM })));
it('counts gradual climbs and descents without losing the turning points or summing jitter', () => {
  expect(elevationChange(track([0, 1, 2, 1, 0, 1]))).toEqual({ gain: 0, loss: 0 });
  expect(elevationChange(track([10, 11, 12, 13, 15, 14, 15, 13, 11, 10, 11, 14]))).toEqual({ gain: 9, loss: 5 });
});
it('never joins missing heights or separate GPS segments', () => {
  expect(elevationChange(track([100, 95, null, 30, 35], [-15, -10]))).toEqual({ gain: 10, loss: 5 });
  expect(elevationChange(track([100], [10, null, 8]))).toBeNull();
});
it('uses the distance preference for efficiency, including net regen', () => {
  expect(efficiency(9, 500, 'metric')).toBe('18.0 Wh/km');
  expect(efficiency(-1, 1609.344, 'imperial')).toBe('-1.0 Wh/mi');
  expect(efficiency(0, 3, 'metric')).toBe('0.0 Wh/km');
  expect(efficiency(20, 0, 'metric')).toBe('—');
  expect(efficiency(null, 15, 'metric')).toBe('—');
});
it('formats valid local starts independently of optional end times', () => {
  const start = '2026-03-01T12:00:00Z';
  expect(timeRange(start, null)).toBe(timeRange(start, 'invalid'));
  expect(timeRange(start, '2026-03-01T13:20:00Z')).not.toBe(timeRange(start));
});
