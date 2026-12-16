import { describe, expect, it } from 'vitest';
import {
  clampViewport,
  coversViewport,
  keyboardViewport,
  moveTimelinePart,
  paddedViewport,
  panViewport,
  pinchViewport,
} from './viewport';

describe('session viewport math', () => {
  it('reuses panning headroom until an edge escapes, even at millisecond zoom', () => {
    const view = { startElapsedMs: 200, endElapsedMs: 400 };
    const range = paddedViewport(view, 1000);
    expect(range).toEqual({ startElapsedMs: 100, endElapsedMs: 500 });
    for (const direction of [-1, 1]) {
      expect(coversViewport(range, panViewport(view, direction * 100, 1000))).toBe(true);
      expect(coversViewport(range, panViewport(view, direction * 101, 1000))).toBe(false);
    }
    expect(paddedViewport({ startElapsedMs: 0, endElapsedMs: 1 }, 10)).toEqual({ startElapsedMs: 0, endElapsedMs: 2 });
    expect(paddedViewport({ startElapsedMs: 9, endElapsedMs: 10 }, 10)).toEqual({
      startElapsedMs: 8,
      endElapsedMs: 10,
    });
  });

  it('clamps a viewport to a one-millisecond minimum and duration', () => {
    expect(clampViewport({ startElapsedMs: 0, endElapsedMs: 0 }, 1_000)).toEqual({
      startElapsedMs: 0,
      endElapsedMs: 1,
    });
    expect(clampViewport({ startElapsedMs: 900, endElapsedMs: 2_000 }, 1_000)).toEqual({
      startElapsedMs: 0,
      endElapsedMs: 1_000,
    });
  });

  it('pans without leaving the full-duration bounds', () => {
    expect(panViewport({ startElapsedMs: 200, endElapsedMs: 600 }, -500, 1_000)).toEqual({
      startElapsedMs: 0,
      endElapsedMs: 400,
    });
  });

  it('steps by at least one millisecond at maximum zoom without crossing either edge', () => {
    const start = { startElapsedMs: 0, endElapsedMs: 1 };
    const end = { startElapsedMs: 1, endElapsedMs: 2 };
    expect(keyboardViewport(start, '+', 2)).toEqual(start);
    expect(keyboardViewport(start, 'ArrowLeft', 2)).toEqual(start);
    expect(keyboardViewport(start, 'ArrowRight', 2)).toEqual(end);
    expect(keyboardViewport(end, 'ArrowRight', 2)).toEqual(end);
  });

  it('preserves the pinch midpoint while zooming', () => {
    expect(pinchViewport({ startElapsedMs: 0, endElapsedMs: 1_000 }, 100, 200, 0.5, 1_000)).toEqual({
      startElapsedMs: 250,
      endElapsedMs: 750,
    });
  });

  it('tracks the time under a moving pinch midpoint, including pure translation', () => {
    const view = { startElapsedMs: 200, endElapsedMs: 600 };
    expect(pinchViewport(view, 100, 200, 0.5, 1000, 0.75)).toEqual({ startElapsedMs: 250, endElapsedMs: 450 });
    expect(pinchViewport(view, 100, 100, 0.5, 1000, 0.75)).toEqual({ startElapsedMs: 100, endElapsedMs: 500 });
  });

  it('keeps the opposite handle fixed and the window inside the ride', () => {
    const view = { startElapsedMs: 200, endElapsedMs: 600 };
    expect(moveTimelinePart(view, 'start', 500, 1000)).toEqual({ ...view, startElapsedMs: 599 });
    expect(moveTimelinePart(view, 'end', -500, 1000)).toEqual({ ...view, endElapsedMs: 201 });
    expect(moveTimelinePart(view, 'window', 500, 1000)).toEqual({ startElapsedMs: 600, endElapsedMs: 1000 });
  });
});
