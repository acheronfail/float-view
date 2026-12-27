import type { Page } from 'playwright';

/** Replay a touch stream at the viewport edge, including in WebKit where Playwright only exposes taps. */
export async function swipeBack(page: Page, side: 'left' | 'right' = 'left') {
  return page.evaluate(async (side) => {
    const x = side === 'left' ? 1 : innerWidth - 1;
    const y = Math.round(innerHeight / 2);
    const target = document.elementFromPoint(x, y)!;
    function send(type: string, distance: number) {
      target.dispatchEvent(
        new PointerEvent(type, {
          pointerType: 'touch',
          pointerId: 71,
          isPrimary: true,
          bubbles: true,
          cancelable: true,
          clientX: x + (side === 'left' ? distance : -distance),
          clientY: y,
        })
      );
    }
    send('pointerdown', 0);
    send('pointermove', 100);
    await new Promise(requestAnimationFrame);
    const ready = !!document.querySelector('.back-swipe.ready');
    send('pointerup', 100);
    return ready;
  }, side);
}
