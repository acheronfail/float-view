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
    traceTransform,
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
    inspection: { ratio: number | null; elapsedMs: number; recordingBreak: RecordingBreak | null } | null;
    inspectionTimeLabel: string;
    readings: PlotReading[];
    allowPinch: boolean;
    traceTransform?: string;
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

  const shortcuts = 'Left and right arrows pan, + and − zoom, Home resets the range.';
  const tooltipRatio = $derived(
    readings.length ? readings[0]!.x / CHART_WIDTH : (inspection?.recordingBreak?.ratio ?? null)
  );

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

  function recordingBreakLabel({ start, end }: RecordingBreak): string {
    return `Recording break · ${elapsedLabel(end - start)} missing · ${elapsedLabel(start)}–${elapsedLabel(end)}`;
  }
</script>

<div class="telemetry-chart-frame peer mt-2 flex items-stretch gap-2">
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
    <!-- The chart keeps its image semantics while accepting focused viewport shortcuts. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <svg
      use:chartTouchInspection={allowPinch}
      class="block h-full w-full touch-pan-y rounded bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
      preserveAspectRatio="none"
      role="img"
      tabindex={onkeydown ? 0 : undefined}
      aria-keyshortcuts={onkeydown ? 'ArrowLeft ArrowRight Plus - Home' : undefined}
      {onkeydown}
      aria-label={`${title} over elapsed time`}
      {...events}
    >
      {#if onkeydown || axis.recordingSeparators.length}
        <desc>{onkeydown ? shortcuts : ''} {axis.recordingSeparators.map(recordingBreakLabel).join('; ')}</desc>
      {/if}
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
      <g transform={traceTransform}>{@render children()}</g>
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
      {#each axis.recordingSeparators as gap (gap.end)}
        <g data-recording-break data-start-elapsed-ms={gap.start} data-end-elapsed-ms={gap.end}>
          <title>{recordingBreakLabel(gap)}</title>
          <line
            x1={gap.ratio * CHART_WIDTH}
            x2={gap.ratio * CHART_WIDTH}
            y1="0"
            y2={CHART_HEIGHT}
            stroke="var(--app-canvas)"
            stroke-width="5"
            vector-effect="non-scaling-stroke"
          />
          <line
            x1={gap.ratio * CHART_WIDTH}
            x2={gap.ratio * CHART_WIDTH}
            y1="0"
            y2={CHART_HEIGHT}
            stroke="var(--app-muted)"
            stroke-width="1.5"
            stroke-dasharray="4 3"
            vector-effect="non-scaling-stroke"
          />
        </g>
      {/each}
      {#if selection}
        <rect x="0" y="0" width={selection.leftX} height={CHART_HEIGHT} fill="var(--app-surface)" fill-opacity="0.82" />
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
    {#if inspection}
      <!-- A compositor transform prevents partial cursor repaints in WebKit.
           Clip the full-width layer so it cannot widen the scroll area. -->
      <span aria-hidden="true" class="pointer-events-none absolute inset-0 overflow-hidden">
        <span
          data-history-inspection
          class="absolute inset-0 border-l border-dashed border-accent will-change-transform"
          style:transform={`translate3d(min(${(inspection.ratio ?? 0) * 100}%, calc(100% - 1px)), 0, 0)`}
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
    {#if inspection && tooltipRatio !== null}
      <div
        class="pointer-events-none absolute top-1 z-30 w-max rounded border border-outline bg-surface px-2 py-1 font-mono text-[10px] leading-tight wrap-anywhere shadow"
        style={tooltipStyle(tooltipRatio)}
        role="status"
      >
        <p>{inspectionTimeLabel}</p>
        {#if inspection.recordingBreak}<p>{recordingBreakLabel(inspection.recordingBreak)}</p>{/if}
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
  <p aria-hidden="true" class="mt-1 hidden text-xs text-muted peer-has-[svg:focus-visible]:block">{shortcuts}</p>
{/if}
