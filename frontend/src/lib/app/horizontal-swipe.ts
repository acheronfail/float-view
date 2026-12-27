const EDGE = 20;
const PREVIEW = 12;
const ACTIVATE = 72;

export function inwardDirection(x: number, width: number) {
  if (x <= EDGE) return 1;
  if (x >= width - EDGE) return -1;
  return 0;
}

/** One touch stream. Once scrolling wins, later sideways drift cannot reclaim it. */
export function horizontalSwipe(x: number, y: number, requiredDirection = 0) {
  let direction = 0;
  let cancelled = false;
  let ready = false;
  return (clientX: number, clientY: number) => {
    const dx = clientX - x;
    const dy = clientY - y;
    if (cancelled) return null;
    if (!direction) {
      if (Math.hypot(dx, dy) <= 10) return null;
      if (Math.abs(dx) < 1.5 * Math.abs(dy) || (requiredDirection && Math.sign(dx) !== requiredDirection)) {
        cancelled = true;
        return null;
      }
      direction = Math.sign(dx);
    }
    const distance = direction * dx;
    if (distance <= 0) cancelled = true;
    const crossed = !ready && distance >= ACTIVATE;
    ready = distance >= ACTIVATE;
    return { left: direction > 0, y, distance: distance >= PREVIEW ? distance : 0, ready, crossed };
  };
}
