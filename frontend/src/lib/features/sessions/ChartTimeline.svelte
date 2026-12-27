<script lang="ts">
  import Icon from '$lib/ui/Icon.svelte';
  import PressButton from '$lib/ui/PressButton.svelte';
  import { isPrimaryPointerActivation } from '$lib/ui/activation';
  import { formatChartElapsedTime } from './chart-tooltip';
  import { moveTimelinePart, type TimelinePart, type Viewport } from './viewport';

  let {
    range,
    duration,
    labels,
    overview,
    onchange,
    onreset,
    onclear,
  }: {
    range: Viewport;
    duration: number;
    labels: Viewport;
    overview: { midpointMs: number; endMs: number; markers: number[]; tunes: number[]; faults: number[] };
    onchange: (range: Viewport | null, commit: boolean) => void;
    onreset: () => void;
    onclear?: () => void;
  } = $props();
  const parts = ['start', 'window', 'end'] as const;
  const ticks = Array.from({ length: 41 }, (_, i) => i);

  const left = $derived((100 * range.startElapsedMs) / duration);
  const right = $derived((100 * range.endElapsedMs) / duration);
  // The grip stays usable even when the true interval (the underline) is subpixel.
  // Clamp the enlarged control between the ends so both handles remain reachable.
  const middle = $derived(`clamp(1.5rem, ${(left + right) / 2}%, calc(100% - 1.5rem))`);
  const positions = $derived({
    start: `min(${left}%, calc(${middle} - 1.5rem))`,
    window: middle,
    end: `max(${right}%, calc(${middle} + 1.5rem))`,
  });
  const span = $derived(range.endElapsedMs - range.startElapsedMs);
  const digits = $derived(span < 1000 ? 3 : 1);
  const startLabel = $derived(formatChartElapsedTime(labels.startElapsedMs, span));
  const endLabel = $derived(formatChartElapsedTime(labels.endElapsedMs, span));
  let track: HTMLDivElement;
  let drag: { id: number; part: TimelinePart; start: Viewport; x: number; scale: number; jump: number | null } | null =
    null;

  function clock(elapsedMs: number, digits = 0) {
    const scale = 10 ** digits;
    const time = Math.round(elapsedMs / (1000 / scale));
    const seconds = Math.floor(time / scale);
    const fraction = digits ? '.' + String(time % scale).padStart(digits, '0') : '';
    const hours = Math.floor(seconds / 3600);
    const minutes = String(Math.floor(seconds / 60) % 60);
    const prefix = hours ? `${hours}:${minutes.padStart(2, '0')}` : minutes;
    return `${prefix}:${String(seconds % 60).padStart(2, '0')}${fraction}`;
  }

  function begin(event: PointerEvent) {
    if (drag || !isPrimaryPointerActivation(event)) return;
    const bounds = track.getBoundingClientRect();
    const trackScale = duration / Math.max(1, bounds.width);
    const time = (event.clientX - bounds.left) * trackScale;
    const target = (event.target as Element).closest<HTMLElement>('[data-part]');
    const part = target?.dataset.part as TimelinePart | undefined;
    // Dragging by one grip width pans one visible window, even at high zoom.
    // The resize handles and taps elsewhere still use the whole session scale.
    const scale = part === 'window' && target ? span / target.getBoundingClientRect().width : trackScale;
    const jump = part ? null : time - (range.startElapsedMs + range.endElapsedMs) / 2;
    drag = { id: event.pointerId, part: part ?? 'window', start: range, x: event.clientX, scale, jump };
    if (event.isTrusted) (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function update(event: PointerEvent, commit: boolean) {
    if (!drag || event.pointerId !== drag.id) return;
    const { start, part, x, scale, jump } = drag;
    const delta = event.clientX - x;
    if (commit) drag = null;
    if (jump === null && Math.abs(delta) < 1 && commit) {
      onchange(null, false);
      return;
    }
    if (jump !== null && (!commit || Math.abs(delta) > 10)) return;
    onchange(moveTimelinePart(start, part, jump ?? delta * scale, duration), commit);
  }

  function cancel(event: PointerEvent) {
    if (event.pointerId !== drag?.id) return;
    drag = null;
    onchange(null, false);
  }

  function key(event: KeyboardEvent, part: TimelinePart) {
    if (drag || event.metaKey || event.ctrlKey || event.altKey) return;
    const step = Math.max(1, Math.round(span / 10));
    const delta = {
      ArrowLeft: -step,
      ArrowDown: -step,
      ArrowRight: step,
      ArrowUp: step,
      Home: -duration,
      End: duration,
    }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    onchange(moveTimelinePart(range, part, delta, duration), true);
  }
</script>

<div
  role="group"
  aria-label="Ride timeline"
  class="pointer-events-auto w-full rounded-2xl border border-outline bg-surface p-1.5 shadow-xl"
>
  <div class="flex items-center gap-1.5 text-xs font-semibold">
    <div class="mr-auto pl-2 font-mono text-[11px] font-medium text-balance text-muted">
      <span>{clock(labels.startElapsedMs, digits)}</span> – <span>{clock(labels.endElapsedMs, digits)}</span>
    </div>
    {#if onclear}
      <PressButton
        class="min-h-11 shrink-0 touch-manipulation rounded-xl bg-elevated px-2.5 text-foreground"
        onactivate={onclear}
      >
        Clear point
      </PressButton>
    {/if}
    <PressButton
      class="min-h-11 shrink-0 touch-manipulation rounded-xl bg-accent-soft px-2.5 text-on-accent-soft"
      onactivate={onreset}
    >
      Reset zoom
    </PressButton>
  </div>
  <div
    role="group"
    aria-label="Adjust time range"
    data-swipe-ignore
    class="relative flex h-11 touch-pan-y items-center px-10 select-none"
    onpointerdown={begin}
    onpointermove={(event) => update(event, false)}
    onpointerup={(event) => update(event, true)}
    onpointercancel={cancel}
    onlostpointercapture={cancel}
  >
    <div class="relative h-8 w-full rounded bg-elevated" bind:this={track}>
      <svg
        class="pointer-events-none h-full w-full text-muted"
        aria-hidden="true"
        viewBox="0 0 320 32"
        preserveAspectRatio="none"
      >
        {#each ticks as tick (tick)}
          {@const major = tick % 5 === 0}
          <line
            x1={tick * 8}
            x2={tick * 8}
            y1={major ? 6 : 11}
            y2={major ? 26 : 21}
            stroke="currentColor"
            stroke-opacity={major ? 0.8 : 0.4}
            vector-effect="non-scaling-stroke"
          />
        {/each}
        {#each overview.markers as percent (percent)}
          <rect x={percent * 3.2 - 1.5} width="3" height="20" rx="1" fill="var(--color-orange-500)" />
        {/each}
        {#each overview.tunes as percent (percent)}
          <path
            transform={'translate(' + percent * 3.2 + ' 26)'}
            d="M0 -4 L4 0 0 4 -4 0Z"
            fill="var(--color-violet-500)"
          />
        {/each}
        {#each overview.faults as percent (percent)}
          <rect x={percent * 3.2 - 1.5} y="12" width="3" height="20" rx="1" fill="var(--app-danger)" />
        {/each}
      </svg>
      <div
        class="pointer-events-none absolute bottom-0 h-1 min-w-0.5 -translate-x-1/2 rounded-full bg-accent"
        style:left={`${(left + right) / 2}%`}
        style:width={right - left + '%'}
      ></div>
      {#each parts as part (part)}
        {@const start = part === 'start'}
        {@const end = part === 'end'}
        <div
          role="slider"
          tabindex="0"
          data-part={part}
          aria-label={start ? 'Range start' : end ? 'Range end' : 'Visible window'}
          aria-valuemin={end ? range.startElapsedMs + 1 : 0}
          aria-valuemax={start ? range.endElapsedMs - 1 : end ? duration : duration - span}
          aria-valuenow={end ? range.endElapsedMs : range.startElapsedMs}
          aria-valuetext={start ? startLabel : end ? endLabel : startLabel + ' – ' + endLabel}
          onkeydown={(event) => key(event, part)}
          class="absolute top-1/2 flex h-11 -translate-y-1/2 items-center rounded focus-visible:outline-2 focus-visible:outline-accent {start
            ? 'w-10 -translate-x-full cursor-ew-resize justify-end'
            : end
              ? 'w-10 cursor-ew-resize'
              : 'z-10 min-w-12 -translate-x-1/2 cursor-grab active:cursor-grabbing'}"
          style:left={positions[part]}
          style:width={part === 'window' ? right - left + '%' : undefined}
        >
          {#if start || end}
            <span class="flex h-9 w-5 items-center justify-center rounded bg-accent-fill text-on-accent"
              ><span class="h-4 w-0.5 rounded bg-current"></span></span
            >
          {:else}
            <span class="flex h-8 w-full items-center justify-center bg-accent/15 text-on-accent-soft">
              <span class="grid h-5 w-8 place-items-center rounded-md bg-accent-soft">
                <Icon name="move-horizontal" class="size-5" />
              </span>
            </span>
          {/if}
        </div>
      {/each}
    </div>
  </div>
  <div class="mx-10 grid grid-cols-3 font-mono text-[10px] leading-3 text-muted" aria-hidden="true">
    <span>{clock(0)}</span>
    <span class="text-center">{clock(overview.midpointMs)}</span>
    <span class="text-right">{clock(overview.endMs)}</span>
  </div>
</div>
