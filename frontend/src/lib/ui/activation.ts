export type Activation = () => void | Promise<void>;

const pendingPresses = new WeakMap<EventTarget, () => void>();

function isDisabled(target: EventTarget | null): boolean {
  return target instanceof EventTarget && 'disabled' in target && target.disabled === true;
}

export function isPrimaryPointerActivation(event: Pick<PointerEvent, 'button' | 'isPrimary'>): boolean {
  return event.isPrimary && event.button === 0;
}

export function isKeyboardOrAssistiveClick(event: Pick<MouseEvent, 'detail'>): boolean {
  return event.detail === 0;
}

/** A drag always cancels activation. Fixed dialog controls can suppress compatibility mouse events to keep focus. */
export function activateFromPointer(
  event: PointerEvent,
  action: Activation,
  { preventPointerDownDefault = false }: { preventPointerDownDefault?: boolean } = {}
): void {
  if (!isPrimaryPointerActivation(event) || isDisabled(event.currentTarget)) return;
  const target = event.currentTarget;
  if (!target) return;
  if (preventPointerDownDefault) event.preventDefault();
  pendingPresses.get(target)?.();

  const element = typeof Element !== 'undefined' && target instanceof Element ? target : null;
  const pointerId = event.pointerId;
  const matches = (next: Event) => 'pointerId' in next && next.pointerId === pointerId;
  const cleanup = () => {
    pendingPresses.delete(target);
    element?.removeAttribute('data-pointer-pressed');
    target.removeEventListener('pointerup', finish);
    target.removeEventListener('pointercancel', cancel);
    target.removeEventListener('pointerleave', cancel);
    target.removeEventListener('lostpointercapture', cancel);
    target.removeEventListener('pointermove', move);
  };
  const cancel = (next: Event) => {
    if ('pointerId' in next && next.pointerId !== pointerId) return;
    cleanup();
  };
  const finish = (next: Event) => {
    if (!matches(next)) return;
    cleanup();
    if (
      ('isPrimary' in next && !next.isPrimary) ||
      isDisabled(target) ||
      (element && !element.isConnected) ||
      moved(next)
    )
      return;
    void action();
  };
  const moved = (next: Event) => {
    if (!('clientX' in next) || !('clientY' in next)) return false;
    const x = Number(next.clientX);
    const y = Number(next.clientY);
    if (Math.hypot(x - event.clientX, y - event.clientY) > 10) return true;
    // Pointer capture keeps events on the control even after the pointer leaves it.
    const bounds = element?.getBoundingClientRect();
    return !!bounds && (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom);
  };
  const move = (next: Event) => {
    if (matches(next) && moved(next)) cleanup();
  };
  pendingPresses.set(target, cleanup);
  element?.setAttribute('data-pointer-pressed', '');
  target.addEventListener('pointerup', finish);
  target.addEventListener('pointercancel', cancel);
  target.addEventListener('pointerleave', cancel);
  target.addEventListener('lostpointercapture', cancel);
  target.addEventListener('pointermove', move);
  if (event.isTrusted && element?.isConnected) element.setPointerCapture(pointerId);
}

export function activateFromKeyboardOrAssistiveClick(event: MouseEvent, action: Activation): void {
  if (!isKeyboardOrAssistiveClick(event) || isDisabled(event.currentTarget)) return;
  void action();
}
