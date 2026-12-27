<script lang="ts">
  import { selectionFeedback } from './selection-feedback';
  import { isPrimaryPointerActivation } from '$lib/ui/activation';
  import Icon from '$lib/ui/Icon.svelte';
  import { activeBackSurface } from '$lib/ui/back-dismissal';
  import { horizontalSwipe, inwardDirection } from './horizontal-swipe';

  let { dashboard, backHref, onactivate }: { dashboard?: HTMLElement; backHref?: string; onactivate: () => void } =
    $props();
  type Swipe = ReturnType<typeof horizontalSwipe>;
  let preview = $state<ReturnType<Swipe['move']>>(null);
  let visible = $state(false);

  $effect(() => {
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    let touch: { id: number; swipe: Swipe; target: HTMLElement | string } | undefined;
    function cancel() {
      if (!touch) return;
      touch = undefined;
      visible = false;
    }
    function destination() {
      if (!dashboard) return activeBackSurface() ?? backHref;
      if (dashboard.closest('[inert]') || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      return dashboard;
    }
    function start(event: PointerEvent) {
      cancel();
      if (event.pointerType !== 'touch' || !isPrimaryPointerActivation(event)) return;
      const direction = dashboard ? 0 : inwardDirection(event.clientX, window.innerWidth);
      if (!dashboard && !direction) return;
      const node = event.target;
      if (
        !(node instanceof Element) ||
        node.closest('input, textarea, select, [role="slider"], [contenteditable="true"]')
      )
        return;
      if (dashboard) {
        // Include safe-area gutters but leave header controls alone.
        if (node.closest('a') || (!dashboard.contains(node) && !node.matches('.app-shell, .app-content'))) return;
        const bounds = dashboard.getBoundingClientRect();
        if (event.clientY < bounds.top || event.clientY > bounds.bottom) return;
      } else if (node.closest('[data-swipe-ignore], [data-dashboard-widget], .leaflet-container, .overflow-x-auto'))
        return;
      const target = destination();
      if (!target) return;
      preview = null;
      touch = { id: event.pointerId, target, swipe: horizontalSwipe(event.clientX, event.clientY, direction) };
    }
    // WebKit needs a non-passive listener before touch-down or panning can cancel the pointer stream.
    // Reserve only horizontal movement here. Pointer events own feedback and activation.
    function preventScroll(event: TouchEvent) {
      if (!touch || !event.cancelable || event.touches.length !== 1) return;
      const point = event.touches[0]!;
      if (touch.swipe.claim(point.clientX, point.clientY)) event.preventDefault();
    }
    function move(event: PointerEvent) {
      if (!touch || touch.id !== event.pointerId) return;
      if (touch.target !== destination()) return cancel();
      const next = touch.swipe.move(event.clientX, event.clientY);
      if (!next) return;
      // Custom cards implement manual vertical scrolling and still need the move to cancel holds.
      event.preventDefault();
      preview = next;
      visible = next.distance > 0;
      if (next.crossed) selectionFeedback();
    }
    function finish(event: PointerEvent) {
      if (!touch || touch.id !== event.pointerId) return;
      const activate =
        visible &&
        preview?.ready &&
        event.isPrimary &&
        touch.target === destination() &&
        touch.swipe.move(event.clientX, event.clientY)?.ready;
      cancel();
      if (activate) onactivate();
    }
    window.addEventListener('touchmove', preventScroll, { ...options, passive: false });
    window.addEventListener('pointerdown', start, options);
    window.addEventListener('pointermove', move, options);
    window.addEventListener('pointerup', finish, options);
    window.addEventListener('pointercancel', cancel, options);
    window.addEventListener('lostpointercapture', cancel, options);
    window.addEventListener('floatview:back', cancel, options);
    window.addEventListener('popstate', cancel, options);
    window.addEventListener('blur', cancel, { signal: controller.signal });
    window.addEventListener('resize', cancel, options);
    document.addEventListener('visibilitychange', cancel, options);
    return () => controller.abort();
  });
  // Native modal dialogs sit above every z-index. A manual popover can
  // present the hint in the top layer without changing focus or hit testing.
  function showHint(node: HTMLElement, startY: number) {
    node.showPopover?.();
    // Anchor to the start of the swipe so small vertical movements never flip the hint.
    const style = getComputedStyle(node);
    const halfHeight = node.offsetHeight / 2;
    const offset = halfHeight + 52;
    const min = parseFloat(style.getPropertyValue('--safe-top')) + halfHeight + 6;
    const max = window.innerHeight - parseFloat(style.getPropertyValue('--safe-bottom')) - halfHeight - 6;
    function place(y: number) {
      const center = y - offset >= min ? y - offset : y + offset;
      node.style.top = Math.max(min, Math.min(max, center)) + 'px';
    }
    place(startY);
    return { update: place };
  }
</script>

{#if preview}
  <div
    aria-hidden="true"
    popover="manual"
    use:showHint={preview.y}
    class:menu-swipe={!!dashboard}
    class:back-swipe={!dashboard}
    class="swipe pointer-events-none fixed z-[100] flex h-11 items-center gap-1 rounded-full border text-sm font-semibold shadow-lg {preview.ready
      ? 'border-transparent bg-accent-fill text-on-accent'
      : 'border-outline bg-elevated text-foreground'}"
    class:left={preview.left}
    class:visible
    class:ready={preview.ready && visible}
    style:--reveal={visible ? Math.min(110, 20 + preview.distance * 1.5) + 'px' : '0px'}
  >
    <Icon name={dashboard ? 'ellipsis-vertical' : 'arrow-left'} class="shrink-0 text-xl" />
    <span style:opacity={Math.max(0, Math.min(1, (preview.distance - 32) / 14))}>{dashboard ? 'Menu' : 'Back'}</span>
  </div>
{/if}

<style>
  .swipe {
    --safe-top: env(safe-area-inset-top, 0px);
    --safe-bottom: env(safe-area-inset-bottom, 0px);
    inset: auto;
    margin: 0;
    overflow: visible;
    padding-block: 0;
    right: env(safe-area-inset-right, 0px);
    width: 96px;
    padding-inline: 12px;
    translate: calc(100% - var(--reveal)) -50%;
    opacity: 0;
    transition:
      translate var(--motion-normal) var(--motion-ease),
      opacity var(--motion-fast);
  }
  .swipe.left {
    left: env(safe-area-inset-left, 0px);
    right: auto;
    flex-direction: row-reverse;
    translate: calc(var(--reveal) - 100%) -50%;
  }
  .swipe.visible {
    opacity: 1;
    transition:
      background-color var(--motion-fast),
      color var(--motion-fast);
  }
  @media (prefers-reduced-motion: no-preference) {
    .ready {
      animation: settle var(--motion-panel) var(--motion-ease);
    }
    @keyframes settle {
      40% {
        scale: 1.07;
      }
    }
  }
</style>
