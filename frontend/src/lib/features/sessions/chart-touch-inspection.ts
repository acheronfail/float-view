export function touchDirection(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) return 'pending';
  return Math.abs(dx) > Math.abs(dy) ? 'inspect' : 'scroll';
}

// Pointer Events still own inspection. This action only arbitrates native scrolling:
// cancelling pointermove or changing touch-action mid-gesture cannot stop a scroll.
export function chartTouchInspection(node: HTMLElement, allowPinch: boolean) {
  let start: { id: number; x: number; y: number } | null = null;
  let intent: 'pending' | 'inspect' | 'scroll' = 'pending';

  function reset() {
    start = null;
    intent = 'pending';
  }

  function begin(event: TouchEvent) {
    if (start || !event.touches.length) return;
    const touch = event.touches[0]!;
    start = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
  }

  function move(event: TouchEvent) {
    if (!start) return;
    const touch = Array.from(event.touches).find((touch) => touch.identifier === start!.id);
    if (!touch) return;
    if (intent === 'pending') {
      if (event.touches.length > 1) {
        if (allowPinch && event.cancelable) event.preventDefault();
        return;
      }
      // Decide early, before the browser's scroll threshold. Once chosen, retain
      // ownership until release so vertical finger drift cannot steal inspection.
      intent = touchDirection(touch.clientX - start.x, touch.clientY - start.y);
    }
    if (intent === 'inspect' && event.cancelable) event.preventDefault();
  }

  function end(event: TouchEvent) {
    if (!event.touches.length) reset();
  }

  node.addEventListener('touchstart', begin, { passive: true });
  node.addEventListener('touchmove', move, { passive: false });
  node.addEventListener('touchend', end);
  node.addEventListener('touchcancel', reset);
  return {
    update(value: boolean) {
      allowPinch = value;
      reset();
    },
    destroy() {
      node.removeEventListener('touchstart', begin);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', end);
      node.removeEventListener('touchcancel', reset);
    },
  };
}
