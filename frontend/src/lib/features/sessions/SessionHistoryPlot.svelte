<script module lang="ts">
  export const CHART_WIDTH = 320;
  export const CHART_HEIGHT = 96;

  export interface PlotReading {
    id: string;
    label: string;
    value: string;
    color: string;
    x: number;
    y: number;
  }
</script>

<script lang="ts">
  import '$lib/ui/telemetry-chart.css';
  import type { Snippet } from 'svelte';
  import { chartTouchInspection } from './chart-touch-inspection';
  import type { recordingTimeline } from './recording-time';
  import type { Viewport } from './viewport';

  type Timeline = ReturnType<typeof recordingTimeline>;
  type RecordingBreak = Timeline['recordingSeparators'][number];

  let {
    title,
    gridLines,
    tickLabels,
    axis,
    selection,
    panEdge,
    inspection,
    inspectionTimeLabel,
    readings,
    allowPinch,
    traceRange,
    traceViewBox,
    contextViewBox,
    context,
    events,
    onkeydown,
    annotations,
    children,
  }: {
    title: string;
    gridLines: number[];
    tickLabels: string[];
    axis: Timeline;
    selection: { leftX: number; rightX: number; startX: number; endX: number } | null;
    panEdge: 'start' | 'end' | null;
    inspection: { ratio: number } | null;
    inspectionTimeLabel: string;
    readings: PlotReading[];
    allowPinch: boolean;
    traceRange?: Viewport;
    traceViewBox?: string;
    contextViewBox?: string;
    context?: Snippet;
    onkeydown?: (event: KeyboardEvent) => void;
    events: {
      onpointerdown: (event: PointerEvent) => void;
      onpointermove: (event: PointerEvent) => void;
      onpointerup: (event: PointerEvent) => void;
      onpointercancel: (event: PointerEvent) => void;
      onpointerleave: (event: PointerEvent) => void;
      onlostpointercapture: (event: PointerEvent) => void;
      oncontextmenu: (event: MouseEvent) => void;
    };
    annotations?: Snippet;
    children: Snippet;
  } = $props();

  const descriptionId = $props.id();
  const shortcuts = 'Left and right arrows pan, + and − zoom, Home resets the range.';

  function tooltipStyle(ratio: number): string {
    ratio = Math.max(0, Math.min(1, ratio));
    // Keep the crosshair and its dots clear, even when the tooltip needs to wrap.
    const side = ratio <= 0.5 ? 'left' : 'right';
    const inset = `calc(${Math.min(ratio, 1 - ratio) * 100}% + 0.75rem)`;
    return `${side}: ${inset}; max-width: calc(100% - ${inset})`;
  }

  function elapsedLabel(elapsedMs: number): string {
    const seconds = Math.floor(elapsedMs / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function recordingBreakLabel({ start, end, label }: RecordingBreak): string {
    return `${label} · ${elapsedLabel(end - start)} missing · ${elapsedLabel(start)}–${elapsedLabel(end)}`;
  }
</script>

<!-- Reserve half a dot at the last sample so it stays inside the sticky header's covered width. -->
<div class="telemetry-chart-frame peer mt-2 flex items-stretch gap-2 pr-1">
  <div
    class="flex h-full shrink-0 flex-col text-right text-[10px] leading-none text-muted {tickLabels.length > 1
      ? 'justify-between'
      : 'justify-center'}"
    aria-hidden="true"
  >
    {#each tickLabels as label, index (index)}<span>{label}</span>{/each}
  </div>
  <div class="relative isolate min-w-0 flex-1">
    {@render annotations?.()}
    <span id={descriptionId} hidden>
      {onkeydown ? shortcuts : ''}
      {axis.recordingSeparators.map(recordingBreakLabel).join('; ')}
    </span>
    <!-- Keep focus and pointer capture on a stationary box. Composite the
         traces separately from the page so WebKit cannot split them across
         scroll tiles. Moving the viewBox preserves stroke widths at high zoom. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      use:chartTouchInspection={allowPinch}
      style:content-visibility="auto"
      class="relative h-full w-full touch-pan-y overflow-clip rounded bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      data-swipe-ignore
      role="img"
      tabindex={onkeydown ? 0 : undefined}
      aria-keyshortcuts={onkeydown ? 'ArrowLeft ArrowRight Plus - Home' : undefined}
      {onkeydown}
      aria-label={`${title} over elapsed time`}
      aria-describedby={descriptionId}
      {...events}
    >
      {#if contextViewBox && context}
        <div class="pointer-events-none absolute inset-0 will-change-transform">
          <svg class="block h-full w-full" viewBox={contextViewBox} preserveAspectRatio="none" aria-hidden="true">
            {@render context()}
          </svg>
        </div>
      {/if}
      {#key traceRange}
        <div data-history-traces class="pointer-events-none absolute inset-0 will-change-transform">
          <svg
            class="block h-full w-full overflow-hidden"
            viewBox={traceViewBox ?? `0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {#if contextViewBox}
              <rect width={CHART_WIDTH} height={CHART_HEIGHT} fill="var(--app-canvas)" />
            {/if}
            {@render children()}
          </svg>
        </div>
      {/key}
      <svg
        class="pointer-events-none absolute inset-0 h-full w-full"
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {#each gridLines as y, index (index)}
          <line
            x1="0"
            x2={CHART_WIDTH}
            y1={y}
            y2={y}
            stroke="var(--app-muted)"
            stroke-opacity="0.35"
            stroke-dasharray="2 2"
            vector-effect="non-scaling-stroke"
          />
        {/each}
        {#each axis.separators as ratio (ratio)}
          <line
            data-map-separator
            x1={ratio * CHART_WIDTH}
            x2={ratio * CHART_WIDTH}
            y1="0"
            y2={CHART_HEIGHT}
            stroke="var(--app-canvas)"
            stroke-width="4"
            vector-effect="non-scaling-stroke"
          />
          <line
            x1={ratio * CHART_WIDTH}
            x2={ratio * CHART_WIDTH}
            y1="0"
            y2={CHART_HEIGHT}
            stroke="var(--app-muted)"
            stroke-dasharray="4 3"
            vector-effect="non-scaling-stroke"
          />
        {/each}
        {#if selection}
          <rect
            x="0"
            y="0"
            width={selection.leftX}
            height={CHART_HEIGHT}
            fill="var(--app-surface)"
            fill-opacity="0.82"
          />
          <rect
            x={selection.rightX}
            y="0"
            width={CHART_WIDTH - selection.rightX}
            height={CHART_HEIGHT}
            fill="var(--app-surface)"
            fill-opacity="0.82"
          />
          {#each [selection.startX, selection.endX] as x, index (index)}
            <line x1={x} x2={x} y1="0" y2={CHART_HEIGHT} stroke="var(--app-accent)" stroke-width="1.5" />
          {/each}
        {/if}
      </svg>
      {#each axis.recordingSeparators as gap (gap.end)}
        <span
          data-recording-break
          data-start-elapsed-ms={gap.start}
          data-end-elapsed-ms={gap.end}
          class="pointer-events-none absolute inset-0"
          style:transform={`translate3d(${gap.ratio * 100}%, 0, 0)`}
        >
          <span class="absolute inset-y-0 left-0 w-[5px] -translate-x-1/2 bg-canvas">
            <span
              class="mx-auto block h-full w-[1.5px] bg-[repeating-linear-gradient(to_bottom,currentColor_0_4px,transparent_4px_7px)] {gap.label ===
              'Disconnected'
                ? 'text-accent'
                : 'text-muted'}"
            ></span>
          </span>
        </span>
      {/each}
    </div>
    {#if inspection}
      <!-- A compositor transform prevents partial cursor repaints in WebKit.
           Clip the full-width layer so it cannot widen the scroll area. -->
      <span aria-hidden="true" class="pointer-events-none absolute inset-0 overflow-hidden">
        <span
          data-history-inspection
          class="absolute inset-0 border-l border-dashed border-accent will-change-transform"
          style:transform={`translate3d(min(${inspection.ratio * 100}%, calc(100% - 1px)), 0, 0)`}
        ></span>
      </span>
      <!-- Keep dots in CSS pixels: the plot SVG stretches each axis independently. -->
      {#each readings as reading (reading.id)}
        <span
          data-history-point
          aria-hidden="true"
          class="pointer-events-none absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-canvas"
          style:left={`${(reading.x / CHART_WIDTH) * 100}%`}
          style:top={`${(reading.y / CHART_HEIGHT) * 100}%`}
          style:background={reading.color}
        ></span>
      {/each}
    {/if}
    {#if panEdge}
      <div
        class="pointer-events-none absolute inset-y-0 z-20 w-1.5 bg-warning shadow-[0_0_0.5rem_var(--app-warning)] {panEdge ===
        'start'
          ? 'left-0 rounded-l'
          : 'right-0 rounded-r'}"
        aria-hidden="true"
      ></div>
    {/if}
    {#if inspection && readings.length}
      <div
        class="pointer-events-none absolute top-1 z-30 w-max rounded border border-outline bg-surface px-2 py-1 font-mono text-[10px] leading-tight wrap-anywhere shadow"
        style={tooltipStyle(inspection.ratio)}
        role="status"
      >
        <p>{inspectionTimeLabel}</p>
        <div class="space-y-0.5">
          {#each readings as reading (reading.id)}
            <div class="flex flex-wrap gap-x-2" style:color={reading.color}>
              <span class="min-w-0 text-left">{reading.label}:</span>
              <span class="ml-auto min-w-0 text-right">{reading.value}</span>
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>
</div>
{#if onkeydown}
  <p aria-hidden="true" class="mt-1 hidden text-xs text-muted peer-has-[:focus-visible]:block">{shortcuts}</p>
{/if}
