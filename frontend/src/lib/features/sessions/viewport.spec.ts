import { describe, expect, it } from 'vitest';
import { clampViewport, keyboardViewport, panViewport, pinchViewport } from './viewport';

describe('session viewport math', () => {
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
});
