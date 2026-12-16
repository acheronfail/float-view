import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, paginateSamples, reduceSeries, type ReferenceSample } from './session-reference';
import { SESSION_DATA_VECTORS } from './session-vectors';

const rows: ReferenceSample[] = [
  { sequence: 1, elapsedMs: 0, values: { voltage: 60, current: 1 } },
  { sequence: 2, elapsedMs: 500, values: { voltage: 55, current: null } },
  { sequence: 3, elapsedMs: 1_000, values: { voltage: 62, current: 3 } },
  { sequence: 4, elapsedMs: 10_000, values: { voltage: 58, current: 2 } },
];
const snapshot = {
  historyRevision: 2,
  committedSampleSequence: 4,
  committedEventSequence: 0,
  committedElapsedMs: 10_000,
  committedLocationSequence: 0,
  committedLocationElapsedMs: 0,
};
const range = { startElapsedMs: 0, endElapsedMs: 10_000 };

describe('reference historical kernels', () => {
  it('keeps M4 extrema, role deduplication, and time-gap generations', () => {
    const result = reduceSeries(rows, ['voltage'], range, 2, { thresholdSeconds: 2 });
    expect(result.voltage.values).toEqual([60, 55, 62, 58]);
    expect(result.voltage.generations).toEqual([0, 0, 0, 1]);
    expect(result.voltage.sequence).toEqual([1, 2, 3, 4]);
  });

  it('uses the preceding ride phase and retained resolution in series and across exact pages', () => {
    const samples = rows.map((row, index) => ({
      ...row,
      elapsedMs: index * 2000,
      rideState: index === 1 ? 'riding' : 'idle',
    }));
    for (const retainedResolutionSeconds of [0, 2]) {
      const timing = { ridingPersistenceMs: 100, expectedPersistenceMs: 1000, retainedResolutionSeconds };
      const series = (thresholdSeconds: number | null) =>
        reduceSeries(samples, ['voltage'], range, 8, { thresholdSeconds }, timing).voltage.generations;
      expect(series(null)).toEqual(retainedResolutionSeconds ? [0, 0, 0, 0] : [0, 0, 1, 1]);
      expect(series(1)).toEqual([0, 1, 2, 3]);
      expect(paginateSamples(samples, 2, null, timing).automaticGapAfter).toEqual([false, !retainedResolutionSeconds]);
    }
  });

  it('round-trips bounded revision-bound cursors and pages without duplication', () => {
    const cursor = decodeCursor(encodeCursor({ sessionId: 'session-1', snapshot, range, elapsedMs: 0, sequence: 0 }));
    const page = paginateSamples(rows, 2, cursor);
    expect(page.rows.map((row) => row.sequence)).toEqual([1, 2]);
    expect(page.nextKey?.sequence).toBe(2);
    expect(() => decodeCursor('not-a-cursor')).toThrow();
  });

  it('keeps immutable edge/tie/gap vectors and excludes no fields from late discovery', () => {
    const vector = SESSION_DATA_VECTORS[0]!;
    expect(Object.isFrozen(SESSION_DATA_VECTORS)).toBe(true);
    expect(Object.isFrozen(vector.samples)).toBe(true);
    const reduced = reduceSeries(vector.samples, vector.fields, vector.range, 4, vector.policies[0]!);
    expect(reduced.speedKph.sequence).toContain(10);
    expect(reduced.speedKph.sequence).toContain(18);
    expect(reduced.extensionLate.values.at(-1)).toBe(1.1);
    expect(reduced.speedKph.values).toEqual(vector.expectedSegments.speedKph);
    expect(reduced.speedKph.generations).toEqual(vector.expectedGenerations.speedKph);
  });

  it('covers dense sample/event pages and rejects cursor replay across snapshots', () => {
    const vector = SESSION_DATA_VECTORS[1]!;
    const seed = { sessionId: 'vector', snapshot: vector.snapshot, range: vector.range, elapsedMs: 0, sequence: 0 };
    const first = paginateSamples(vector.samples, 4, decodeCursor(encodeCursor(seed)));
    expect(first.rows.map((row) => row.sequence)).toEqual([1, 2, 3, 4]);
    const replay = encodeCursor({ ...seed, snapshot: { ...vector.snapshot, historyRevision: 99 } });
    expect(() => decodeCursor(replay)).not.toThrow();
    expect(decodeCursor(replay).snapshot.historyRevision).toBe(99);
  });
});
