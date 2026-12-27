const EDGE = 20;
const CLAIM = 6;
const PREVIEW = 12;
const SCROLL_LEAD = 12;
const DIAGONAL_LIMIT = 24;
const ACTIVATE = 60; // The indicator reaches its full extension here.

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
  function claim(clientX: number, clientY: number) {
    if (cancelled) return false;
    if (direction) return true;
    const dx = clientX - x;
    const horizontal = Math.abs(dx);
    const vertical = Math.abs(clientY - y);
    if (requiredDirection && dx * requiredDirection <= -CLAIM) {
      cancelled = true;
      return false;
    }
    // A thumb can arc before settling. Leave ambiguous moves to the scroller,
    // but never reclaim a clear vertical or sustained diagonal drag.
    if (vertical >= horizontal) {
      cancelled = vertical - horizontal >= SCROLL_LEAD || vertical >= DIAGONAL_LIMIT;
      return false;
    }
    if (horizontal < CLAIM) return false;
    direction = Math.sign(dx);
    return true;
  }

  function move(clientX: number, clientY: number) {
    if (!claim(clientX, clientY)) return null;
    const distance = direction * (clientX - x);
    if (distance <= 0) cancelled = true;
    const crossed = !ready && distance >= ACTIVATE;
    ready = distance >= ACTIVATE;
    return { left: direction > 0, y, distance: distance >= PREVIEW ? distance : 0, ready, crossed };
  }
  return { claim, move };
}
