export interface Viewport {
  startElapsedMs: number;
  endElapsedMs: number;
}

export function coversViewport(range: Viewport, view: Viewport): boolean {
  return range.startElapsedMs <= view.startElapsedMs && range.endElapsedMs >= view.endElapsedMs;
}

/** Leave half a window to pan in either direction, measured in compact time. */
export function paddedViewport(view: Viewport, duration: number): Viewport {
  const padding = Math.ceil((view.endElapsedMs - view.startElapsedMs) / 2);
  return {
    startElapsedMs: Math.max(0, view.startElapsedMs - padding),
    endElapsedMs: Math.min(duration, view.endElapsedMs + padding),
  };
}

export function clampViewport(viewport: Viewport, durationMs: number): Viewport {
  const duration = Math.max(1, Math.round(durationMs));
  const span = Math.max(1, Math.min(duration, Math.round(viewport.endElapsedMs - viewport.startElapsedMs)));
  const start = Math.max(0, Math.min(duration - span, Math.round(viewport.startElapsedMs)));
  return { startElapsedMs: start, endElapsedMs: start + span };
}

export function panViewport(viewport: Viewport, deltaMs: number, durationMs: number): Viewport {
  const span = viewport.endElapsedMs - viewport.startElapsedMs;
  return clampViewport(
    { startElapsedMs: viewport.startElapsedMs + deltaMs, endElapsedMs: viewport.startElapsedMs + deltaMs + span },
    durationMs
  );
}

export function pinchViewport(
  viewport: Viewport,
  initialDistancePx: number,
  nextDistancePx: number,
  midpointRatio: number,
  durationMs: number,
  currentRatio = midpointRatio
): Viewport {
  if (
    !Number.isFinite(initialDistancePx) ||
    initialDistancePx <= 0 ||
    !Number.isFinite(nextDistancePx) ||
    nextDistancePx <= 0
  )
    return clampViewport(viewport, durationMs);
  const span = viewport.endElapsedMs - viewport.startElapsedMs;
  const nextSpan = (span * initialDistancePx) / nextDistancePx;
  const midpoint = viewport.startElapsedMs + span * Math.max(0, Math.min(1, midpointRatio));
  return clampViewport(
    {
      startElapsedMs: midpoint - nextSpan * currentRatio,
      endElapsedMs: midpoint + nextSpan * (1 - currentRatio),
    },
    durationMs
  );
}

export function keyboardViewport(viewport: Viewport, key: string, durationMs: number): Viewport | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const step = Math.max(1, Math.round((viewport.endElapsedMs - viewport.startElapsedMs) / 4));
      return panViewport(viewport, key === 'ArrowLeft' ? -step : step, durationMs);
    }
    case '+':
    case '-':
      return pinchViewport(viewport, 1, key === '+' ? 2 : 0.5, 0.5, durationMs);
    case 'Home':
      return { startElapsedMs: 0, endElapsedMs: durationMs };
    default:
      return null;
  }
}

export type TimelinePart = 'start' | 'window' | 'end';

export function moveTimelinePart(view: Viewport, part: TimelinePart, delta: number, duration: number): Viewport {
  const { startElapsedMs, endElapsedMs } = view;
  if (part === 'start')
    return {
      startElapsedMs: Math.max(0, Math.min(endElapsedMs - 1, Math.round(startElapsedMs + delta))),
      endElapsedMs,
    };
  if (part === 'end')
    return {
      startElapsedMs,
      endElapsedMs: Math.min(duration, Math.max(startElapsedMs + 1, Math.round(endElapsedMs + delta))),
    };
  return panViewport(view, delta, duration);
}
