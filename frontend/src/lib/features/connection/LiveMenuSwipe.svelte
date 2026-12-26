<script lang="ts">
  import { selectionFeedback } from '$lib/app/selection-feedback';
  import { isPrimaryPointerActivation } from '$lib/ui/activation';
  import Icon from '$lib/ui/Icon.svelte';
  import { menuSwipe } from './menu-swipe';

  let { dashboard, onopen }: { dashboard: HTMLElement; onopen: () => void } = $props();
  type Move = ReturnType<typeof menuSwipe>;
  let preview = $state<ReturnType<Move>>(null);
  let visible = $state(false);

  $effect(() => {
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    let touch: { id: number; move: Move } | undefined;
    function cancel() {
      if (!touch) return;
      touch = undefined;
      visible = false;
    }
    function blocked() {
      return dashboard.closest('[inert]') || document.querySelector('dialog[open], [aria-modal="true"]');
    }
    function start(event: PointerEvent) {
      cancel();
      if (event.pointerType !== 'touch' || !isPrimaryPointerActivation(event) || blocked()) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest('input, textarea, select, a, [role="slider"]')) return;
      // Include the safe-area gutters, but leave header controls and other surfaces alone.
      if (!dashboard.contains(target) && !target.matches('.app-shell, .app-content')) return;
      const bounds = dashboard.getBoundingClientRect();
      if (event.clientY < bounds.top || event.clientY > bounds.bottom) return;
      touch = { id: event.pointerId, move: menuSwipe(event.clientX, event.clientY) };
    }
    function move(event: PointerEvent) {
      if (!touch || touch.id !== event.pointerId) return;
      if (blocked()) return cancel();
      const next = touch.move(event.clientX, event.clientY);
      if (!next) return;
      // Custom cards implement manual vertical scrolling and still need the move to cancel holds.
      event.preventDefault();
      preview = next;
      visible = next.distance > 0;
      if (next.crossed) selectionFeedback();
    }
    function finish(event: PointerEvent) {
      if (!touch || touch.id !== event.pointerId) return;
      const open =
        visible && preview?.ready && event.isPrimary && !blocked() && touch.move(event.clientX, event.clientY)?.ready;
      cancel();
      if (open) onopen();
    }
    window.addEventListener('pointerdown', start, options);
    window.addEventListener('pointermove', move, options);
    window.addEventListener('pointerup', finish, options);
    window.addEventListener('pointercancel', cancel, options);
    window.addEventListener('lostpointercapture', cancel, options);
    window.addEventListener('blur', cancel, { signal: controller.signal });
    window.addEventListener('resize', cancel, options);
    document.addEventListener('visibilitychange', cancel, options);
    return () => controller.abort();
  });
</script>

{#if preview}
  <div
    aria-hidden="true"
    class="menu-swipe pointer-events-none fixed z-40 flex h-11 items-center gap-1 rounded-full border text-sm font-semibold shadow-lg {preview.ready
      ? 'border-transparent bg-accent-fill text-on-accent'
      : 'border-outline bg-elevated text-foreground'}"
    class:left={preview.left}
    class:visible
    class:ready={preview.ready && visible}
    style:top={preview.y + 'px'}
    style:--reveal={visible ? Math.min(110, 20 + preview.distance * 1.5) + 'px' : '0px'}
  >
    <Icon name="ellipsis-vertical" class="shrink-0 text-xl" />
    <span style:opacity={Math.max(0, Math.min(1, (preview.distance - 32) / 14))}>Menu</span>
  </div>
{/if}

<style>
  .menu-swipe {
    right: env(safe-area-inset-right, 0px);
    width: 96px;
    padding-inline: 12px;
    translate: calc(100% - var(--reveal)) -50%;
    opacity: 0;
    transition:
      translate var(--motion-normal) var(--motion-ease),
      opacity var(--motion-fast);
  }
  .menu-swipe.left {
    left: env(safe-area-inset-left, 0px);
    right: auto;
    flex-direction: row-reverse;
    translate: calc(var(--reveal) - 100%) -50%;
  }
  .menu-swipe.visible {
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
