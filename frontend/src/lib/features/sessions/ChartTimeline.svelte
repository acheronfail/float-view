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
    overview: { path: string; markers: number[]; faults: number[] };
    onchange: (range: Viewport | null, commit: boolean) => void;
    onreset: () => void;
    onclear?: () => void;
  } = $props();
  const parts = ['start', 'window', 'end'] as const;
  const left = $derived((100 * range.startElapsedMs) / duration);
  const right = $derived((100 * range.endElapsedMs) / duration);
  // Leave a separate pan target between the grips even for subpixel time windows.
  const center = $derived((left + right) / 2);
  const positions = $derived({
    start: `min(${left}%, calc(${center}% - 0.75rem))`,
    window: center + '%',
    end: `max(${right}%, calc(${center}% + 0.75rem))`,
  });
  const span = $derived(range.endElapsedMs - range.startElapsedMs);
  const startLabel = $derived(formatChartElapsedTime(labels.startElapsedMs));
  const endLabel = $derived(formatChartElapsedTime(labels.endElapsedMs));
  let track: HTMLDivElement;
  let drag: { id: number; part: TimelinePart; start: Viewport; x: number; scale: number; jump: number | null } | null =
    null;

  function begin(event: PointerEvent) {
    if (drag || !isPrimaryPointerActivation(event)) return;
    const bounds = track.getBoundingClientRect();
    const scale = duration / Math.max(1, bounds.width);
    const time = (event.clientX - bounds.left) * scale;
    const target = (event.target as Element).closest<HTMLElement>('[data-part]');
    const part = target?.dataset.part as TimelinePart | undefined;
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
  class="pointer-events-auto flex w-full items-center gap-1 rounded-2xl border border-outline bg-surface p-1.5 shadow-xl"
>
  <div class="min-w-0 flex-1">
    <div class="flex justify-between gap-1 px-2 font-mono text-[10px] text-muted">
      <span>{startLabel}</span><span>{endLabel}</span>
    </div>
    <div
      role="group"
      aria-label="Adjust time range"
      class="relative flex h-11 touch-pan-y items-center px-8 select-none"
      onpointerdown={begin}
      onpointermove={(event) => update(event, false)}
      onpointerup={(event) => update(event, true)}
      onpointercancel={cancel}
      onlostpointercapture={cancel}
    >
      <div class="relative h-8 w-full rounded bg-canvas" bind:this={track}>
        <svg
          class="pointer-events-none h-full w-full text-muted"
          aria-hidden="true"
          viewBox="0 0 320 32"
          preserveAspectRatio="none"
        >
          <path
            d={overview.path}
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
          />
          {#each overview.markers as percent (percent)}
            <rect x={percent * 3.2 - 1} width="2" height="12" fill="var(--color-orange-500)" />
          {/each}
          {#each overview.faults as percent (percent)}
            <rect x={percent * 3.2 - 1} width="2" height="16" fill="var(--app-danger)" />
          {/each}
        </svg>
        <div
          class="absolute inset-y-0 rounded border-y-2 border-accent bg-accent/15"
          style:left={left + '%'}
          style:right={100 - right + '%'}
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
              ? 'w-7 -translate-x-full cursor-ew-resize justify-end'
              : end
                ? 'w-7 cursor-ew-resize'
                : 'z-10 min-w-6 -translate-x-1/2 cursor-grab active:cursor-grabbing'}"
            style:left={positions[part]}
            style:width={part === 'window' ? right - left + '%' : undefined}
          >
            {#if start || end}
              <span class="flex h-9 w-4 items-center justify-center rounded bg-accent-fill text-on-accent"
                ><span class="h-4 w-0.5 rounded bg-current"></span></span
              >
            {/if}
          </div>
        {/each}
      </div>
    </div>
  </div>
  {#if onclear}
    <PressButton
      class="grid size-11 place-items-center rounded-lg text-muted"
      aria-label="Clear chart inspection"
      onactivate={onclear}><Icon name="x" class="size-5" /></PressButton
    >
  {/if}
  <PressButton
    class="flex min-h-11 min-w-11 flex-col items-center justify-center rounded-xl bg-accent-fill px-2 text-xs font-semibold text-on-accent"
    aria-label="Reset chart zoom"
    onactivate={onreset}
  >
    <Icon name="rotate-cw" class="size-4" />Reset
  </PressButton>
</div>
