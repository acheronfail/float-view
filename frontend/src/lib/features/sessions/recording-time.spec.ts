import { describe, expect, it } from 'vitest';
import {
  compactElapsed,
  compactViewport,
  originalElapsed,
  originalViewport,
  recordingTimeline,
} from './recording-time';
import { buildPathSegments, pointAtElapsed } from './history-geometry';
import { historyTrend } from './history-trend';
import { chartMarkerGroups } from './marker-groups';
import { paddedViewport, panViewport, pinchViewport } from './viewport';
import type { SessionRecordingBreak } from '$lib/backend/contract';

const breaks: SessionRecordingBreak[] = [[2000, 68000, 'pause']];
const viewport = { startElapsedMs: 0, endElapsedMs: 70000 };
const options = { width: 100, height: 50, viewport, recordingBreaks: breaks, domain: { min: 0, max: 10 } };
const column = {
  elapsedMs: [0, 2000, 68000, 70000],
  sequence: [1, 2, 3, 4],
  values: [0, 10, 5, 0],
  generations: [0, 0, 1, 1],
};

describe('confirmed recording time', () => {
  it.each(['pause', 'unknown', 'connectionLoss'] as const)('collapses %s only above 60 seconds', (reason) => {
    for (const duration of [59_999, 60_000, 60_001]) {
      const gaps: SessionRecordingBreak[] = [[2000, 2000 + duration, reason]];
      const axis = recordingTimeline(viewport, gaps);
      const expected = duration > 60_000 ? 70_000 - duration : 70_000;
      expect(axis.duration).toBe(expected);
      expect(axis.recordingSeparators).toHaveLength(duration > 60_000 ? 1 : 0);
      expect(compactElapsed(70_000, gaps)).toBe(expected);
      expect(originalElapsed(expected, gaps)).toBe(70_000);
      expect(recordingTimeline(viewport, gaps, [viewport]).duration).toBe(expected);
    }
  });

  it('keeps the battery check and brief loss in the full session around a long disconnect', () => {
    const full = { startElapsedMs: 0, endElapsedMs: 6_566_655 };
    const mixed: SessionRecordingBreak[] = [
      [7830, 3_283_408, 'unknown'],
      [3_964_110, 3_968_288, 'connectionLoss'],
    ];
    const axis = recordingTimeline(full, mixed);
    expect(axis.duration).toBe(3_291_077);
    expect(axis.recordingSeparators).toEqual([
      { start: 7830, end: 3_283_408, ratio: 7830 / axis.duration, label: 'Disconnected' },
    ]);
    expect(axis.elapsedAt(0)).toBe(0);
    expect(axis.elapsedAt(1)).toBe(full.endElapsedMs);
    expect(axis.ratioAt(7830)).toBe(axis.ratioAt(3_283_408));
    expect(axis.ratioAt(60_000)).toBeNull();
    expect(compactElapsed(3_968_288, mixed) - compactElapsed(3_964_110, mixed)).toBe(4178);
    expect(originalViewport(compactViewport(full, mixed), mixed)).toEqual(full);
  });

  it('collapses only confirmed intervals and keeps original times reversible', () => {
    const axis = recordingTimeline(viewport, breaks);
    expect(axis.duration).toBe(4000);
    expect(axis.ratioAt(2000)).toBe(0.5);
    expect(axis.ratioAt(68000)).toBe(0.5);
    expect(axis.ratioAt(5000)).toBeNull();
    expect(axis.elapsedAt(0.75)).toBe(69000);
    expect(axis.elapsedAt(0)).toBe(0);
    expect(axis.elapsedAt(1)).toBe(70000);
    for (const time of [0, 1000, 68000, 69000, 70000])
      expect(originalElapsed(compactElapsed(time, breaks), breaks)).toBe(time);
    expect(axis.recordingSeparators).toEqual([{ start: 2000, end: 68000, ratio: 0.5, label: 'Paused' }]);
    expect(recordingTimeline(viewport).duration).toBe(70000);
  });

  it('projects traces, inspection and markers consistently without bridging', () => {
    expect(buildPathSegments(column, options)).toEqual(['M 0.00 48.00 L 50.00 2.00', 'M 50.00 25.00 L 100.00 48.00']);
    expect(historyTrend(column, options, 100).paths).toEqual(buildPathSegments(column, options));
    expect(pointAtElapsed(column, 69000, options.domain, options)?.x).toBe(75);
    expect(pointAtElapsed(column, 5000, options.domain, options)).toBeNull();
    expect(chartMarkerGroups([{ sequence: 1, elapsedMs: 69000 }], viewport, 100, undefined, breaks)[0]?.percent).toBe(
      75
    );
    expect(buildPathSegments(column, { ...options, recordingBreaks: [] })[1]).toMatch(/^M 97\.14 /);
  });

  it('composes map selections with recording breaks', () => {
    const intervals = [
      { startElapsedMs: 1000, endElapsedMs: 69000 },
      { startElapsedMs: 69500, endElapsedMs: 70000 },
    ];
    const axis = recordingTimeline(viewport, breaks, intervals);
    expect(axis.duration).toBe(2500);
    expect(axis.ratioAt(68000)).toBe(0.4);
    expect(axis.elapsedAt(0.6)).toBe(68500);
    expect(axis.ratioAt(69250)).toBeNull();
    expect(axis.separators).toEqual([0.8]);
    expect(axis.recordingSeparators[0]?.ratio).toBe(0.4);
  });

  it('handles offscreen points, clipped breaks and wholly missing viewports', () => {
    const axis = recordingTimeline({ startElapsedMs: 1000, endElapsedMs: 69000 }, breaks);
    expect(axis.ratioAt(0)).toBe(-0.5);
    expect(axis.ratioAt(70000)).toBe(1.5);
    const missing = recordingTimeline({ startElapsedMs: 3000, endElapsedMs: 7000 }, breaks);
    expect(missing.duration).toBe(0);
    expect(missing.ratioAt(0)).toBeNull();
    expect(missing.elapsedAt(0.5)).toBeNull();
    const missingOptions = { ...options, viewport: { startElapsedMs: 3000, endElapsedMs: 7000 } };
    expect(buildPathSegments(column, missingOptions)).toEqual([]);
    expect(pointAtElapsed(column, 0, options.domain, missingOptions)).toBeNull();
    expect(recordingTimeline({ startElapsedMs: 68001, endElapsedMs: 70000 }, breaks).recordingSeparators).toEqual([]);
  });

  it('zooms and pans by recorded time across the collapsed seam', () => {
    const compact = compactViewport(viewport, breaks);
    const zoomed = pinchViewport(compact, 100, 200, 0.75, 4000);
    expect(originalViewport(zoomed, breaks)).toEqual({ startElapsedMs: 1500, endElapsedMs: 69500 });
    expect(originalViewport(paddedViewport(zoomed, 4000), breaks)).toEqual({
      startElapsedMs: 500,
      endElapsedMs: 70000,
    });
    expect(originalViewport(panViewport(zoomed, -1000, 4000), breaks)).toEqual({
      startElapsedMs: 500,
      endElapsedMs: 68500,
    });
  });
});
