<script lang="ts">
  import { ENERGY_COUNTERS, MAX_SESSION_SERIES_BUCKETS, defaultUnitPreferences } from '$lib/backend/contract';
  import { displayMeasurement, displayUnit } from '$lib/features/measurements/format';
  import { faultLabel, type RideFault } from '$lib/features/faults/faults';
  import {
    compactElapsed,
    compactViewport,
    originalElapsed,
    originalViewport,
    recordingTimeline,
  } from './recording-time';
  import { MapSeriesLoader } from './map-series';
  import { chartMarkerGroups } from './marker-groups';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import type { SessionLocationPoint, SessionMetadata, RecordedTune, SessionRideMarker } from '$lib/backend/contract';
  import type { SessionReviewController } from '$lib/backend/session-controller';
  import type { SessionSeriesResult } from '$lib/backend/session-data';
  import { backendState } from '$lib/backend/state.svelte';
  import { reportFrontendPerformance } from '$lib/backend/performance-log';
  import { activateFromKeyboardOrAssistiveClick, activateFromPointer } from '$lib/ui/activation';
  import { axisTicks, formatAxisTick, zeroReference, type NumericDomain } from './history-geometry';
  import { elevationPath, elevationY, inspectElevation, visibleElevation } from './elevation-history';
  import { historyTrend, trendWindowMs } from './history-trend';
  import { loadSessionEnergy } from './session-energy';
  import { sessionSeriesGroups } from './session-series-groups';
  import { Y_TICK_COUNT, chartDomain, chartDomainFromExtrema, chartExtrema, chartShowsMinimum } from './chart-extrema';
  import { buildChartTooltipEntries, formatChartElapsedTime, rideTimeClock } from './chart-tooltip';
  import SessionHistoryPlot, { CHART_HEIGHT, CHART_WIDTH, type PlotReading } from './SessionHistoryPlot.svelte';
  import {
    formatSessionFieldValue,
    sessionChartGroups,
    sessionFieldIsChartable,
    sessionFieldUnit,
    sortSessionFields,
    type SessionChartGroup,
  } from './session-fields';
  import { firstVisibleChartField, toggleChartField } from './chart-visibility';
  import {
    clampViewport,
    coversViewport,
    keyboardViewport,
    paddedViewport,
    panViewport,
    pinchViewport,
    type Viewport,
  } from './viewport';
  import SectionTitle from '../../ui/SectionTitle.svelte';
  import Spinner from '../../ui/Spinner.svelte';
  import PressButton from '../../ui/PressButton.svelte';
  import ChartTimeline from './ChartTimeline.svelte';
  import { touchDirection } from './chart-touch-inspection';

  let {
    smoothCharts = true,
    showRideTime = false,
    following = false,
    oninspect = () => {},
    liveVersion = 0,
    tunes = [],
    ontuneselect = () => {},
    markers = [],
    firmwareFaults = [],
    onfaultselect = () => {},
    selectedPoint = null,
    onmarkerselect = () => {},
    metadata,
    onfirstchart = () => {},
    onselectionchange = () => {},
    onviewportchange = () => {},
    filterByMap = false,
    intervals = null,
    filterError = null,
    ondataerror = () => {},
    initialViewport = null,
    locationTrack = null,
  }: {
    smoothCharts?: boolean;
    showRideTime?: boolean;
    following?: boolean;
    oninspect?: () => void;
    liveVersion?: number;
    tunes?: RecordedTune[];
    ontuneselect?: (tune: RecordedTune) => void;
    markers?: SessionRideMarker[];
    firmwareFaults?: RideFault[];
    onfaultselect?: (elapsedMs: number) => void;
    selectedPoint?: { elapsedMs: number } | null;
    onmarkerselect?: (group: SessionRideMarker[]) => void;
    metadata: SessionMetadata;
    onfirstchart?: () => void;
    onselectionchange?: (elapsedMs: number) => void;
    onviewportchange?: (viewport: Viewport) => void;
    filterByMap?: boolean;
    intervals?: Viewport[] | null;
    filterError?: string | null;
    ondataerror?: (reason: unknown) => void;
    initialViewport?: Viewport | null;
    locationTrack?: SessionLocationPoint[][] | null;
  } = $props();
  let plot = $state<HTMLElement | null>(null);
  let width = $state(0);
  let viewport = $state.raw<Viewport>(
    initialViewport ?? { startElapsedMs: 0, endElapsedMs: metadata.summary.totalElapsedMs }
  );
  let previewViewport = $state.raw<Viewport | null>(null);
  let pendingPreview: Viewport | null = null;
  let previewFrame: number | null = null;
  type ChartSeries = SessionSeriesResult & { previewWidth?: number };
  const previewGroups = new SvelteMap<number, ChartSeries>();
  const previewReads = new SvelteSet<number>();
  let previewTimer: number | null = null;
  let previewGeneration = 0;
  // Keep the last painted range per group until its replacement arrives.
  // Only groupResults records completion of a settled query.
  const paintedGroups = new SvelteMap<number, ChartSeries>();
  // Retain one reduced full-ride result per loaded group so a change to
  // visibility or smoothing also applies to newly exposed edges during a pan.
  const overviewGroups = new SvelteMap<number, SessionSeriesResult>();
  let lastPlotKey = '';
  let loading = $state(false);
  let error = $state<string | null>(null);
  let groupResults = new SvelteMap<number, SessionSeriesResult>();
  let groupLoading = new SvelteMap<number, boolean>();
  let groupErrors = new SvelteMap<number, string>();
  let hiddenFields = new SvelteSet<string>();
  // Keep the in-flight guard outside Svelte's reactive graph. The initial
  // loading effect must not rerun just because it updates the loading map.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const inFlightGroups = new Map<number, Promise<void>>();
  let groupNodes = new SvelteMap<number, HTMLElement>();
  const PREFETCH_MARGIN = 160;
  const nearbyGroups = new SvelteSet<number>();
  let firstPaint = true;
  let interactionGroup: number | undefined;
  let groupObserver: IntersectionObserver | null = null;
  let resizeFrame: number | null = null;
  let reviewController: SessionReviewController | null = null;
  let mapLoader: MapSeriesLoader | null = null;
  let loadGeneration = 0;
  let lastRequestKey = '';
  let lastSnapshotKey = '';
  let retryVersion = $state(0);
  let outsideFilter = $state(false);
  const chartIntervals = $derived(filterByMap ? (intervals ?? []) : undefined);
  let activeField = $state('');
  let inspectionMs = $state(0);
  let exactStatus = $state<'idle' | 'exact'>('idle');
  let rideClock = $state<ReturnType<typeof rideTimeClock> | 'loading' | 'unavailable'>('loading');
  let inspectionFrame: number | null = null;
  let queuedInspection: number | null = null;
  let pinned = $state(false);
  let mouseDevice = $state(false);
  let longTaskObserver: PerformanceObserver | null = null;
  let longTaskCount = 0;
  let longTaskTotalMs = 0;
  let longTaskMaxMs = 0;

  const ELEVATION_COLOR = 'var(--app-accent)';
  const MIN_SELECTION_PIXELS = 8;
  const fields = $derived(sortSessionFields(metadata.fields.filter((field) => sessionFieldIsChartable(field.name))));
  const fieldGroups = $derived(sessionSeriesGroups(fields));
  const chartGroups = $derived(sessionChartGroups(fields));
  const visibleViewport = $derived(previewViewport ?? viewport);
  const axis = $derived(recordingTimeline(visibleViewport, metadata.recordingBreaks, chartIntervals));
  const breakTotals = $derived.by(() => {
    const totals = new SvelteMap<string, number>();
    for (const { label, start, end } of axis.recordingSeparators) {
      totals.set(label, (totals.get(label) ?? 0) + (end - start));
    }
    return totals;
  });
  // The overview filling an exposed edge must follow the same zoom cutoff
  // as the detail layer, even before the padded read completes.
  const smoothVisible = $derived(smoothCharts && trendWindowMs(axis.duration, width) > 0);
  // Invert the source range's position on the compact time axis. This keeps
  // the preview surface plot-sized even at millisecond zoom on a long ride.
  function traceViewBox(range: Viewport) {
    if (
      filterByMap ||
      axis.duration <= 0 ||
      (range.startElapsedMs === visibleViewport.startElapsedMs && range.endElapsedMs === visibleViewport.endElapsedMs)
    )
      return undefined;
    const start = axis.ratioAt(range.startElapsedMs) ?? 0;
    const end = axis.ratioAt(range.endElapsedMs) ?? 1;
    if (end <= start) return undefined;
    const span = CHART_WIDTH / (end - start);
    return `${-start * span} 0 ${span} ${CHART_HEIGHT}`;
  }

  const fullRange = $derived({ startElapsedMs: 0, endElapsedMs: Math.max(1, metadata.summary.totalElapsedMs) });
  const showingFullRange = $derived(
    visibleViewport.startElapsedMs === 0 && visibleViewport.endElapsedMs === fullRange.endElapsedMs
  );
  const fullViewBox = $derived(traceViewBox(fullRange));
  let inspectionVisible = $derived(exactStatus !== 'idle');
  const inspectionTimeLabel = $derived.by(() => {
    if (!showRideTime) return `${formatChartElapsedTime(inspectionMs, axis.duration)} session time`;
    if (rideClock === 'loading') return 'Loading ride time…';
    if (rideClock === 'unavailable') return 'Ride time unavailable';
    const time = formatChartElapsedTime(rideClock(inspectionMs), axis.duration);
    return metadata.prune.targetResolutionSeconds === null ? `${time} ride time` : `≈${time} ride time`;
  });
  const inspection = $derived.by(() => {
    if (!inspectionVisible) return null;
    const ratio = axis.ratioAt(inspectionMs);
    if (ratio === null || ratio < 0 || ratio > 1) return null;
    return { ratio, elapsedMs: inspectionMs };
  });
  const hasElevation = $derived(
    locationTrack?.some((segment) => segment.some((point) => point.altitudeM !== null)) ?? false
  );
  // Follow the gesture immediately for plots on screen. Updating the SVG
  // separators and route geometry of distant plots can wait for the first
  // visible frame. Scrolling into the margin always uses the current axis.
  let settledAxis = $state.raw<ReturnType<typeof recordingTimeline> | null>(null);
  const speedGroup = $derived(fieldGroups.findIndex((group) => group.some((field) => field.name === 'speedKph')));
  const elevationAxis = $derived(
    speedGroup < 0 || nearbyGroups.has(speedGroup) || filterByMap || inspection ? axis : (settledAxis ?? axis)
  );
  const elevation = $derived(hasElevation ? visibleElevation(locationTrack ?? [], elevationAxis) : null);
  const elevationTicks = $derived(
    elevation ? [...new Set([elevation.max, elevation.min / 2 + elevation.max / 2, elevation.min])] : []
  );
  const units = $derived(backendState.settings?.unitPreferences ?? defaultUnitPreferences);
  const elevationUnit = $derived(displayUnit('m', units));
  const elevationReadings = $derived.by<PlotReading[]>(() => {
    const ratio = inspection?.ratio;
    if (!inspection || !elevation || ratio == null || ratio < 0 || ratio > 1) return [];
    const point = inspectElevation(elevation.points, inspection.elapsedMs, ratio, width);
    if (!point) return [];
    return [
      {
        id: 'elevation',
        label: 'Elevation',
        value: `${formatElevation(point.altitude)} ${elevationUnit}`,
        color: ELEVATION_COLOR,
        x: point.ratio * CHART_WIDTH,
        y: elevationY(point.altitude, elevation.min, elevation.max, CHART_HEIGHT),
      },
    ];
  });

  const duration = $derived(fullRange.endElapsedMs);
  const compactDuration = $derived(Math.max(1, compactElapsed(duration, metadata.recordingBreaks)));
  const isZoomed = $derived(viewport.endElapsedMs - viewport.startElapsedMs < duration);
  const timedFaults = $derived(
    firmwareFaults.flatMap((fault) => (fault.elapsedMs === null ? [] : [{ ...fault, elapsedMs: fault.elapsedMs }]))
  );
  const visibleTunes = $derived(
    chartMarkerGroups(tunes, visibleViewport, width, chartIntervals, metadata.recordingBreaks)
  );
  const visibleMarkers = $derived(
    chartMarkerGroups(markers, visibleViewport, width, chartIntervals, metadata.recordingBreaks)
  );
  const visibleFaults = $derived(
    chartMarkerGroups(timedFaults, visibleViewport, width, chartIntervals, metadata.recordingBreaks)
  );
  const overview = $derived.by(() => {
    const positions = (items: { sequence: number; elapsedMs: number }[]) =>
      chartMarkerGroups(items, fullRange, 320, undefined, metadata.recordingBreaks).map((group) => group.percent);
    return {
      midpointMs: originalElapsed(compactDuration / 2, metadata.recordingBreaks),
      endMs: duration,
      tunes: positions(tunes),
      markers: positions(markers),
      faults: positions(timedFaults),
    };
  });
  const pointers = new SvelteMap<number, { x: number; y: number }>();
  type Contact = { x: number; y: number; plot: HTMLElement };
  let lastTap: (Contact & { time: number }) | null = null;
  let gesture:
    | (Contact & {
        kind: 'pending' | 'scroll' | 'inspect' | 'pinch' | 'pan' | 'zoom';
        viewport: Viewport;
        bounds: DOMRect;
        distance: number;
      })
    | null = null;

  let gestureStartedAt: number | null = null;
  let gesturePreviewReported = false;
  let selectionStartElapsedMs = $state<number | null>(null);
  let selectionEndElapsedMs = $state<number | null>(null);
  let panEdge = $state<'start' | 'end' | null>(null);
  const selectionRange = $derived.by(() => {
    if (selectionStartElapsedMs === null || selectionEndElapsedMs === null) return null;
    const startX = (axis.ratioAt(selectionStartElapsedMs) ?? 0) * CHART_WIDTH;
    const endX = (axis.ratioAt(selectionEndElapsedMs) ?? 0) * CHART_WIDTH;
    return {
      startX,
      endX,
      leftX: Math.min(startX, endX),
      rightX: Math.max(startX, endX),
    };
  });
  const plotEvents = {
    onpointerdown: beginGesture,
    onpointermove: moveGesture,
    onpointerup: endGesture,
    onpointercancel: cancelGesture,
    oncontextmenu: preventChartContextMenu,
    onlostpointercapture: (event: PointerEvent) => {
      if (event.target === event.currentTarget) cancelGesture(event);
    },
    onpointerleave: (event: PointerEvent) => {
      if (event.pointerType !== 'touch' && !pinned) dismissInspection();
    },
  };
  const plotOptions = $derived({
    selection: selectionRange,
    panEdge,
    inspection,
    inspectionTimeLabel,
    allowPinch: !filterByMap,
    events: plotEvents,
    onkeydown: filterByMap ? undefined : navigateChart,
  });

  const rideTimeBoundary = $derived(
    `${metadata.snapshot.historyRevision}:${metadata.snapshot.committedSampleSequence}`
  );
  $effect(() => {
    if (!showRideTime) return;
    void rideTimeBoundary;
    const controller = backendState.createSessionReviewController(untrack(() => metadata));
    let active = true;
    rideClock = 'loading';
    void controller.loadRideTime().then(
      ({ intervals }) => {
        if (active) rideClock = rideTimeClock(intervals);
      },
      () => {
        if (active) rideClock = 'unavailable';
      }
    );
    return () => {
      active = false;
      controller.dispose();
    };
  });

  $effect(() => {
    if (!following) return;
    const endElapsedMs = metadata.summary.totalElapsedMs;
    untrack(() => {
      viewport = { startElapsedMs: 0, endElapsedMs };
    });
  });
  $effect(() => {
    if (!liveVersion) return;
    untrack(() => {
      reset();
      dismissInspection();
    });
  });

  $effect(() => {
    onviewportchange(viewport);
  });

  $effect.pre(() => {
    const plotKey = JSON.stringify([
      metadata.summary.sessionId,
      metadata.snapshot,
      metadata.recordingBreaks,
      metadata.fields,
      width,
      retryVersion,
      backendState.settings?.historyGapThresholdSeconds,
    ]);
    const requestKey = JSON.stringify([filterByMap, intervals, filterError, viewport, plotKey]);
    if (requestKey === lastRequestKey) return;
    lastRequestKey = requestKey;
    const snapshotKey = JSON.stringify(metadata.snapshot);
    const growingSnapshot = lastSnapshotKey !== '' && lastSnapshotKey !== snapshotKey && following && !filterByMap;
    lastSnapshotKey = snapshotKey;
    untrack(() => {
      loadGeneration++;
      mapLoader?.cancel();
      inFlightGroups.clear();
      // A pan supersedes pending work but can reuse completed windows from
      // the controller's bounded cache while the plot and snapshot match.
      if (filterByMap || plotKey !== lastPlotKey) {
        reviewController?.dispose();
        reviewController = null;
        mapLoader = null;
        overviewGroups.clear();
        settledAxis = null;
        if (!growingSnapshot) paintedGroups.clear();
      }
      lastPlotKey = filterByMap ? '' : plotKey;
      groupResults.clear();
      groupLoading.clear();
      groupErrors.clear();
      loading = false;
      error = null;
      resetGesture();
      lastTap = null;
      if (filterByMap && axis.indexAt(inspectionMs) < 0) {
        outsideFilter = selectedPoint?.elapsedMs === inspectionMs;
        dismissInspection();
      }
      if (!activeField && fields.length)
        activeField = fields.find((field) => !hiddenFields.has(field.name))?.name ?? '';
      if (!width || !fieldGroups.length || (filterByMap && (!intervals?.length || filterError))) return;
      loadNearbyGroups(true);
    });
  });

  function loadNearbyGroups(refresh: boolean) {
    if (!width) return;
    // A pointer or key event identifies the exact plot. Don't force a
    // synchronous layout of every SVG to rediscover it on each update.
    let first = refresh ? interactionGroup : undefined;
    if (refresh) interactionGroup = undefined;
    // IntersectionObserver can still describe the previous screen when
    // someone scrolls to a plot and immediately starts a pinch.
    if (first === undefined || !groupNodes.has(first)) {
      first = refresh ? 0 : undefined;
      let best = refresh ? 0 : -Infinity;
      for (const index of nearbyGroups) {
        const box = groupNodes.get(index)?.getBoundingClientRect();
        if (!box) continue;
        const overlap = Math.min(window.innerHeight, box.bottom) - Math.max(0, box.top);
        if (overlap > best) {
          best = overlap;
          first = index;
        }
      }
    }
    if (first === undefined) return;
    // A cache hit still builds SVG paths. Let the plot under the gesture
    // paint before nearby plots compete for the same frame and read slots.
    const generation = loadGeneration;
    void loadSeriesGroup(first, width).then(() => {
      if (generation !== loadGeneration) return;
      requestAnimationFrame(() => {
        if (generation !== loadGeneration) return;
        if (refresh && !previewViewport) settledAxis = axis;
        for (const index of nearbyGroups) {
          if (index !== first) void loadSeriesGroup(index, width);
        }
      });
    });
  }

  function chartGroupRequestIndex(chartGroup: SessionChartGroup): number {
    const index = fieldGroups.findIndex((group) =>
      chartGroup.fields.some((field) => group.some((candidate) => candidate.name === field.name))
    );
    return index < 0 ? 0 : index;
  }

  function chartGroupsForRequestGroup(index: number): SessionChartGroup[] {
    return chartGroups.filter((chartGroup) => chartGroupRequestIndex(chartGroup) === index);
  }

  function chartReadings(
    result: SessionSeriesResult | undefined,
    chartGroup: SessionChartGroup,
    domain: NumericDomain
  ): PlotReading[] {
    return buildChartTooltipEntries(chartGroup, result?.columns, hiddenFields, inspectionMs, domain, {
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
      viewport: visibleViewport,
      intervals: chartIntervals,
      recordingBreaks: metadata.recordingBreaks,
    }).map(({ field, point }) => {
      const unit = field.format === 'percent' ? null : sessionFieldUnit(field.name);
      return {
        id: field.name,
        label: field.displayName,
        value: `${point.interpolated ? '≈' : ''}${formatTooltipValue(field.name, point.value)}${unit ? ` ${displayUnit(unit, units)}` : ''}`,
        color: field.color,
        x: point.x,
        y: point.y,
      };
    });
  }

  interface ChartModel {
    range?: Viewport;
    padded: boolean;
    domain: NumericDomain | null;
    hasColumns: boolean;
    hasFiniteValues: boolean;
    paths: Map<string, string[]>;
    bands: Map<string, string[]>;
  }

  // Fit cached traces to the visible readings without rebuilding paths on
  // each pan frame. Both scales include the two-unit plot padding.
  function traceScale(source: NumericDomain, target: NumericDomain) {
    if (source.min === target.min && source.max === target.max) return undefined;
    const scale = (source.max - source.min) / (target.max - target.min);
    const offset = 2 - 2 * scale + ((target.max - source.max) * (CHART_HEIGHT - 4)) / (target.max - target.min);
    return `translate(0 ${offset}) scale(1 ${scale})`;
  }

  function chartModelFor(chartGroup: SessionChartGroup, result: ChartSeries | undefined): ChartModel {
    const range = result?.range ?? fullRange;
    const domain = chartDomain(chartGroup, result?.columns, hiddenFields, range, chartIntervals, units);
    const paths = new SvelteMap<string, string[]>();
    const bands = new SvelteMap<string, string[]>();
    if (domain) {
      chartGroup.fields.forEach((field) => {
        const column = result?.columns[field.name];
        if (column) {
          const trend = historyTrend(
            column,
            {
              width: CHART_WIDTH,
              height: CHART_HEIGHT,
              viewport: range,
              intervals: chartIntervals,
              recordingBreaks: metadata.recordingBreaks,
              domain,
            },
            result?.previewWidth ?? width,
            smoothVisible
          );
          paths.set(field.name, trend.paths);
          bands.set(field.name, trend.bands);
        }
      });
    }
    return {
      range: result?.range,
      padded: result?.previewWidth !== undefined,
      domain,
      hasColumns: chartGroup.fields.some((field) => Boolean(result?.columns[field.name])),
      hasFiniteValues: chartGroup.fields.some((field) =>
        result?.columns[field.name]?.values.some((value) => value !== null && Number.isFinite(value))
      ),
      paths,
      bands,
    };
  }

  function isFieldVisible(fieldName: string): boolean {
    return !hiddenFields.has(fieldName);
  }

  function toggleField(fieldName: string): void {
    const willHide = !hiddenFields.has(fieldName);
    const nextHidden = toggleChartField(hiddenFields, fieldName);
    hiddenFields.clear();
    nextHidden.forEach((name) => hiddenFields.add(name));

    if (willHide && activeField === fieldName) {
      if (!pinned) dismissInspection();
      const group = chartGroups.find((candidate) => candidate.fields.some((field) => field.name === fieldName));
      activeField = group ? (firstVisibleChartField(group.fields, hiddenFields) ?? '') : '';
    } else if (!willHide && !activeField) {
      activeField = fieldName;
    }
  }

  function loadSeriesGroup(index: number, buckets: number) {
    // The observer may enter the first group while its initial read is
    // pending. Both callers must wait for that same read before prefetching.
    const pending = inFlightGroups.get(index);
    if (pending) return pending;
    const generation = loadGeneration;
    const read = fetchSeriesGroup(index, buckets).finally(() => {
      if (generation === loadGeneration) inFlightGroups.delete(index);
    });
    inFlightGroups.set(index, read);
    return read;
  }

  async function readSeriesGroup(index: number, range: Viewport, buckets: number): Promise<SessionSeriesResult> {
    const group = fieldGroups[index]!;
    const threshold = backendState.settings?.historyGapThresholdSeconds ?? null;
    reviewController ??= backendState.createSessionReviewController(metadata);
    mapLoader ??= new MapSeriesLoader(reviewController);
    // A padded preview can cover the whole ride at a finer resolution.
    if (!filterByMap && buckets === width && coversViewport(range, fullRange)) {
      const overview = overviewGroups.get(index);
      if (overview) return overview;
    }
    if (group.some((field) => ENERGY_COUNTERS.some((name) => name === field.name)))
      return loadSessionEnergy(reviewController, metadata, chartIntervals ?? [range], buckets, threshold);
    const names = group.map((field) => field.name);
    const result = filterByMap
      ? await mapLoader.load(names, intervals!, buckets, threshold)
      : await reviewController.loadSeries(
          names,
          Math.max(0, Math.round(range.startElapsedMs)),
          Math.max(0, Math.round(range.endElapsedMs)),
          Math.max(1, Math.min(MAX_SESSION_SERIES_BUCKETS, Math.round(buckets))),
          threshold
        );
    const duty = result.columns.dutyCycle;
    if (!duty) return result;
    return {
      ...result,
      columns: {
        ...result.columns,
        dutyCycle: {
          ...duty,
          values: duty.values.map((value) => (value === null ? null : Math.min(Math.abs(value), 1))),
        },
      },
    };
  }

  async function fetchSeriesGroup(index: number, buckets: number) {
    const group = fieldGroups[index];
    if (!group?.length || groupResults.has(index) || (filterByMap && (!intervals?.length || filterError))) return;
    const generation = loadGeneration;
    const started = globalThis.performance?.now() ?? Date.now();
    groupLoading.set(index, true);
    groupErrors.delete(index);
    loading = true;
    try {
      const result = await readSeriesGroup(index, viewport, buckets);
      if (generation !== loadGeneration) return;
      groupResults.set(index, result);
      paintedGroups.set(index, result);
      if (previewViewport) schedulePreviewReads();
      if (!filterByMap && result.range.startElapsedMs === 0 && result.range.endElapsedMs === duration)
        overviewGroups.set(index, result);
      const paintStarted = globalThis.performance?.now() ?? Date.now();
      requestAnimationFrame(() => {
        if (generation !== loadGeneration) return;
        if (firstPaint) {
          firstPaint = false;
          onfirstchart();
        }
        const groupNode = plot?.querySelector<HTMLElement>(`[data-history-group="${index}"]`);
        reportFrontendPerformance('session-history-group', {
          group: index,
          fields: group.length,
          buckets,
          responseAndStateMs: Math.round((paintStarted - started) * 100) / 100,
          firstPaintMs: Math.round(((globalThis.performance?.now() ?? Date.now()) - started) * 100) / 100,
          observations: Object.values(result.columns).reduce((sum, column) => sum + column.values.length, 0),
          svgCount: groupNode?.querySelectorAll('svg').length ?? 0,
          svgPathSegments: groupNode?.querySelectorAll('path').length ?? 0,
          cacheEntries: reviewController?.cacheStats.entries ?? 0,
          cacheBytes: reviewController?.cacheStats.bytes ?? 0,
          longTaskCount,
          longTaskTotalMs: Math.round(longTaskTotalMs * 100) / 100,
          longTaskMaxMs: Math.round(longTaskMaxMs * 100) / 100,
        });
      });
    } catch (reason) {
      if (generation !== loadGeneration) return;
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
        const message = reason instanceof Error ? reason.message : String(reason);
        paintedGroups.delete(index);
        groupErrors.set(index, message);
        error = message;
        ondataerror(reason);
      }
    } finally {
      if (generation === loadGeneration) {
        groupLoading.delete(index);
        loading = [...groupLoading.values()].some(Boolean);
      }
    }
  }

  function observeGroup(node: HTMLElement, index: number) {
    groupNodes.set(index, node);
    groupObserver?.observe(node);
    return {
      destroy() {
        groupObserver?.unobserve(node);
        groupNodes.delete(index);
        nearbyGroups.delete(index);
      },
    };
  }

  $effect(() => {
    const marker = selectedPoint;
    if (!marker) return;
    untrack(() => {
      outsideFilter = filterByMap && axis.indexAt(marker.elapsedMs) < 0;
      if (outsideFilter) {
        dismissInspection();
        return;
      }
      if (!filterByMap && (marker.elapsedMs < viewport.startElapsedMs || marker.elapsedMs > viewport.endElapsedMs)) {
        const width = Math.max(1, viewport.endElapsedMs - viewport.startElapsedMs);
        viewport = clampViewport(
          { startElapsedMs: marker.elapsedMs - width / 2, endElapsedMs: marker.elapsedMs + width / 2 },
          duration
        );
      }
      pinned = true;
      inspectionMs = marker.elapsedMs;
      exactStatus = 'exact';
    });
  });

  function queueInspection(elapsedMs: number, pin = false) {
    if ((!activeField && !hasElevation) || (filterByMap && axis.indexAt(elapsedMs) < 0)) return;
    pinned = pin;
    oninspect();
    outsideFilter = false;
    const target = Math.max(0, Math.min(duration, Math.round(elapsedMs)));
    queuedInspection = target;
    if (inspectionFrame !== null) return;
    if (typeof window === 'undefined') {
      commitInspection();
      return;
    }
    inspectionFrame = window.requestAnimationFrame(() => {
      inspectionFrame = null;
      commitInspection();
    });
  }

  function commitInspection() {
    if (queuedInspection === null) return;
    const target = queuedInspection;
    queuedInspection = null;
    if (target === inspectionMs && exactStatus === 'exact') return;
    inspectionMs = target;
    onselectionchange(target);
    exactStatus = 'exact';
  }

  function elapsedAtClientX(clientX: number, bounds: DOMRect): number {
    const ratio = Math.max(0, Math.min(1, (clientX - bounds.left) / Math.max(1, bounds.width)));
    return axis.elapsedAt(ratio) ?? 0;
  }

  function navigateChart(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      (event.shiftKey && event.key !== '+') ||
      pointers.size
    )
      return;

    const breaks = metadata.recordingBreaks;
    const next = keyboardViewport(compactViewport(viewport, breaks), event.key, compactDuration);
    if (!next) return;
    event.preventDefault();
    const range = fromCompact(next);
    if (range.startElapsedMs === viewport.startElapsedMs && range.endElapsedMs === viewport.endElapsedMs) return;
    oninspect();
    dismissInspection();
    interactionGroup = Number(
      (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-history-group]')?.dataset.historyGroup
    );
    viewport = range;
  }

  function reset() {
    if (filterByMap) return;
    clearPreview();
    viewport = clampViewport({ startElapsedMs: 0, endElapsedMs: duration }, duration);
  }

  function fromCompact(range: Viewport) {
    const result = originalViewport(range, metadata.recordingBreaks);
    if (range.startElapsedMs === 0) result.startElapsedMs = 0;
    if (range.endElapsedMs === compactDuration) result.endElapsedMs = duration;
    return clampViewport(result, duration);
  }

  // Both contacts can move within one frame. Paint only the latest range, but
  // keep it available for a release that arrives before the next frame.
  function queuePreview(range: Viewport) {
    pendingPreview = range;
    if (previewFrame !== null) return;
    previewFrame = requestAnimationFrame(() => {
      previewFrame = null;
      previewViewport = pendingPreview;
      pendingPreview = null;
      reportGesturePreview();
      schedulePreviewReads();
    });
  }

  // Sample the latest position even during continuous motion. Never restart
  // the timer on movement or queue more work behind a slow read for a group.
  function schedulePreviewReads() {
    if (previewTimer !== null || filterByMap) return;
    previewTimer = window.setTimeout(() => {
      previewTimer = null;
      const view = previewViewport;
      if (!view || coversViewport(viewport, view)) return;
      const padded = paddedViewport(compactViewport(view, metadata.recordingBreaks), compactDuration);
      const range = fromCompact(padded);
      // Extra time for panning occupies extra pixels at the current zoom.
      // Keep both bucket density and the smoothing window at that scale.
      const previewWidth = (width * (padded.endElapsedMs - padded.startElapsedMs)) / Math.max(1, axis.duration);
      for (const index of nearbyGroups) {
        // Wait for the settled read to finish before using its request channel.
        if (!groupResults.has(index) || previewReads.has(index)) continue;
        const previous = previewGroups.get(index);
        if (previous && coversViewport(previous.range, view)) continue;
        void readPreview(index, range, previewWidth);
      }
    }, 100);
  }

  async function readPreview(index: number, range: Viewport, previewWidth: number) {
    const generation = previewGeneration;
    previewReads.add(index);
    try {
      const result = await readSeriesGroup(index, range, Math.ceil(previewWidth));
      if (generation !== previewGeneration || !previewViewport || !nearbyGroups.has(index)) return;
      // The last move may have occurred while this request was in flight.
      if (!coversViewport(range, previewViewport)) schedulePreviewReads();
      if (coverage(range) > coverage(previewGroups.get(index)?.range))
        previewGroups.set(index, { ...result, previewWidth });
    } catch {
      // Keep the previous traces. Only settled reads own errors and retry UI.
    } finally {
      if (generation === previewGeneration) previewReads.delete(index);
    }
  }

  function coverage(range?: Viewport) {
    if (!range) return 0;
    const start = Math.max(0, axis.ratioAt(range.startElapsedMs) ?? 0);
    const end = Math.min(1, axis.ratioAt(range.endElapsedMs) ?? 1);
    return Math.max(0, end - start);
  }

  // Reversing direction can bring the original window back into view before
  // another read completes. Prefer its finer detail on equal coverage.
  function usefulPreview(index: number) {
    const preview = previewGroups.get(index);
    return preview && coverage(preview.range) > coverage(paintedGroups.get(index)?.range) ? preview : undefined;
  }

  function commitPreview(next: Viewport) {
    oninspect();
    viewport = next;
    previewViewport = null;
    // Keep the last useful preview on screen until the exact range arrives.
    for (const index of previewGroups.keys()) {
      const result = usefulPreview(index);
      if (result) paintedGroups.set(index, result);
    }
  }

  function clearPreview() {
    if (previewTimer !== null) window.clearTimeout(previewTimer);
    previewTimer = null;
    previewGeneration++;
    previewReads.clear();
    previewGroups.clear();
    if (previewFrame !== null) cancelAnimationFrame(previewFrame);
    previewFrame = null;
    pendingPreview = null;
    previewViewport = null;
  }

  function changeTimeline(range: Viewport | null, commit: boolean) {
    if (filterByMap) return;
    if (range && !commit) return queuePreview(fromCompact(range));
    if (range) commitPreview(fromCompact(range));
    clearPreview();
  }

  function resetGesture() {
    pointers.clear();
    selectionStartElapsedMs = null;
    selectionEndElapsedMs = null;
    clearPreview();
    gesture = null;
    gestureStartedAt = null;
    gesturePreviewReported = false;
    panEdge = null;
  }

  function reportGesturePreview() {
    if (gesturePreviewReported || gestureStartedAt === null) return;
    gesturePreviewReported = true;
    reportFrontendPerformance('session-history-gesture-preview', {
      mode: gesture?.kind === 'pan' ? 'pan' : 'zoom',
      previewMs: Math.round(((globalThis.performance?.now() ?? Date.now()) - gestureStartedAt) * 100) / 100,
      svgPathSegments: plot?.querySelectorAll('path').length ?? 0,
    });
  }

  function preventChartContextMenu(event: MouseEvent) {
    if (mouseDevice) event.preventDefault();
  }

  function beginGesture(event: PointerEvent) {
    const plot = event.currentTarget as HTMLElement;
    const touch = event.pointerType === 'touch';
    const pan = mouseDevice && event.pointerType === 'mouse' && event.button === 2;
    if (event.button !== 0 && !pan) return;
    if (gesture) {
      if (!touch || gesture.plot !== plot || pointers.size !== 1 || !['pending', 'inspect'].includes(gesture.kind))
        return;
      lastTap = null;
      if (filterByMap) {
        resetGesture();
        return;
      }
      const [first] = pointers.values();
      gesture.kind = 'pinch';
      gesture.x = (first!.x + event.clientX) / 2;
      gesture.distance = Math.max(1, Math.hypot(first!.x - event.clientX, first!.y - event.clientY));
    } else {
      if (!event.isPrimary || (filterByMap && pan)) return;
      const bounds = plot.getBoundingClientRect();
      gesture = {
        plot,
        bounds,
        x: event.clientX,
        y: event.clientY,
        kind: touch ? 'pending' : filterByMap ? 'inspect' : pan ? 'pan' : 'zoom',
        viewport: compactViewport(viewport, metadata.recordingBreaks),
        distance: 0,
      };
      gestureStartedAt = performance.now();
      if (!touch) {
        oninspect();
        if (pan) {
          event.preventDefault();
          dismissInspection();
        } else if (filterByMap) {
          queueInspection(elapsedAtClientX(event.clientX, bounds));
        } else {
          selectionStartElapsedMs = elapsedAtClientX(event.clientX, bounds);
          selectionEndElapsedMs = selectionStartElapsedMs;
        }
      }
    }
    if (event.isTrusted) plot.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function moveGesture(event: PointerEvent) {
    if (!gesture) {
      // WebKit may dispatch a compatibility mouse move after touch release.
      // A pinned reading is replaced only by deliberate input.
      if (pinned) return;
      if ((event.pointerType === 'mouse' || event.pointerType === 'pen') && event.buttons === 0) {
        queueInspection(elapsedAtClientX(event.clientX, (event.currentTarget as HTMLElement).getBoundingClientRect()));
      }
      return;
    }
    if (!pointers.has(event.pointerId)) return;
    const { bounds, viewport: start, x, y } = gesture;
    const width = Math.max(1, bounds.width);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (gesture.kind === 'pending') {
      gesture.kind = touchDirection(event.clientX - x, event.clientY - y);
      if (gesture.kind !== 'pending') lastTap = null;
    }
    if (gesture.kind === 'inspect') {
      queueInspection(elapsedAtClientX(event.clientX, bounds), event.pointerType === 'touch');
    } else if (gesture.kind === 'pinch') {
      const [first, second] = pointers.values();
      const midpoint = (first!.x + second!.x) / 2;
      const distance = Math.max(1, Math.hypot(second!.x - first!.x, second!.y - first!.y));
      queuePreview(
        fromCompact(
          pinchViewport(
            start,
            gesture.distance,
            distance,
            (x - bounds.left) / width,
            compactDuration,
            (midpoint - bounds.left) / width
          )
        )
      );
    } else if (gesture.kind === 'pan') {
      const delta = ((x - event.clientX) / width) * (start.endElapsedMs - start.startElapsedMs);
      const range = fromCompact(panViewport(start, delta, compactDuration));
      queuePreview(range);
      panEdge =
        delta < 0 && range.startElapsedMs === 0 ? 'start' : delta > 0 && range.endElapsedMs === duration ? 'end' : null;
    } else if (gesture.kind === 'zoom') {
      selectionEndElapsedMs = elapsedAtClientX(event.clientX, bounds);
      reportGesturePreview();
    }
  }

  function endGesture(event: PointerEvent) {
    if (!gesture || !pointers.has(event.pointerId)) return;
    const { kind, x, y, bounds, plot } = gesture;
    const previous = viewport;
    const preview = pendingPreview ?? previewViewport;
    if (kind === 'pending' && touchDirection(event.clientX - x, event.clientY - y) === 'pending') {
      const doubleTap =
        !filterByMap &&
        lastTap?.plot === plot &&
        event.timeStamp - lastTap.time <= 320 &&
        Math.hypot(lastTap.x - x, lastTap.y - y) <= 24;
      queueInspection(elapsedAtClientX(x, bounds), true);
      lastTap = doubleTap ? null : { plot, x, y, time: event.timeStamp };
      if (doubleTap) {
        viewport = fromCompact(
          pinchViewport(gesture.viewport, 1, 2, (x - bounds.left) / Math.max(1, bounds.width), compactDuration)
        );
      }
    } else if (preview && !filterByMap) {
      commitPreview(preview);
    } else if (kind === 'zoom' && selectionStartElapsedMs !== null && selectionEndElapsedMs !== null) {
      const start = Math.min(selectionStartElapsedMs, selectionEndElapsedMs);
      const end = Math.max(selectionStartElapsedMs, selectionEndElapsedMs);
      const minimumSpan = (axis.duration / Math.max(1, bounds.width)) * MIN_SELECTION_PIXELS;
      if (
        compactElapsed(end, metadata.recordingBreaks) - compactElapsed(start, metadata.recordingBreaks) >=
        minimumSpan
      ) {
        viewport = clampViewport({ startElapsedMs: start, endElapsedMs: end }, duration);
      } else {
        queueInspection(selectionEndElapsedMs);
      }
    }
    if (viewport !== previous) {
      interactionGroup = Number(plot.closest<HTMLElement>('[data-history-group]')?.dataset.historyGroup);
    }
    // End a pinch on first release. The remaining finger cannot become a tap.
    resetGesture();
  }

  function cancelGesture(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return;
    lastTap = null;
    resetGesture();
  }

  function formatTooltipValue(fieldName: string, value: number): string {
    return formatSessionFieldValue(fieldName, displayMeasurement(value, sessionFieldUnit(fieldName) ?? '', units));
  }

  function dismissInspection() {
    pinned = false;
    lastTap = null;
    queuedInspection = null;
    if (inspectionFrame !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(inspectionFrame);
      inspectionFrame = null;
    }
    exactStatus = 'idle';
  }

  function formatElevation(metres: number): string {
    return formatAxisTick(displayMeasurement(metres, 'm', units));
  }

  onMount(() => {
    if (!plot) return;
    const mouseMedia = window.matchMedia('(hover: hover) and (pointer: fine)');
    const updateMouseDevice = () => {
      mouseDevice = mouseMedia.matches;
    };
    updateMouseDevice();
    mouseMedia.addEventListener('change', updateMouseDevice);
    if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      longTaskObserver = new PerformanceObserver((list) => {
        list.getEntries().forEach((entry) => {
          if (longTaskCount >= 64) return;
          longTaskCount += 1;
          longTaskTotalMs += entry.duration;
          longTaskMaxMs = Math.max(longTaskMaxMs, entry.duration);
          reportFrontendPerformance('session-history-longtask', {
            durationMs: Math.round(entry.duration * 100) / 100,
            count: longTaskCount,
          });
        });
      });
      longTaskObserver.observe({ type: 'longtask', buffered: true });
    }
    // Start the first load without waiting for a resize notification and
    // another animation frame.
    width = Math.floor(plot.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const next = Math.max(0, Math.floor(entries[0]?.contentRect.width ?? 0));
      if (next <= 0 || next === width) return;
      if (resizeFrame !== null && typeof window !== 'undefined') window.cancelAnimationFrame(resizeFrame);
      const commit = () => {
        resizeFrame = null;
        width = next;
      };
      resizeFrame = typeof window === 'undefined' ? null : window.requestAnimationFrame(commit);
      if (resizeFrame === null) commit();
    });
    observer.observe(plot);
    groupObserver = new IntersectionObserver(
      (entries) => {
        let entered = false;
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.historyGroup);
          if (groupNodes.get(index) !== entry.target) continue;
          if (entry.isIntersecting) {
            nearbyGroups.add(index);
            entered = true;
          } else nearbyGroups.delete(index);
        }
        if (entered) loadNearbyGroups(false);
      },
      // `plot` grows with the chart groups and is not a scroll container. If
      // used as the root, every group is intersecting as soon as the page is
      // rendered and the whole session is fetched immediately. The viewport
      // root keeps the first group eager while limiting prefetch to nearby
      // groups.
      { rootMargin: `${PREFETCH_MARGIN}px` }
    );
    groupNodes.forEach((node) => groupObserver?.observe(node));
    return () => {
      mouseMedia.removeEventListener('change', updateMouseDevice);
      observer.disconnect();
      longTaskObserver?.disconnect();
      longTaskObserver = null;
      groupObserver?.disconnect();
      groupObserver = null;
    };
  });

  onDestroy(() => {
    clearPreview();
    if (inspectionFrame !== null && typeof window !== 'undefined') window.cancelAnimationFrame(inspectionFrame);
    if (resizeFrame !== null && typeof window !== 'undefined') window.cancelAnimationFrame(resizeFrame);
    longTaskObserver?.disconnect();
    groupObserver?.disconnect();
    loadGeneration++;
    mapLoader?.cancel();
    reviewController?.dispose();
  });
</script>

<div bind:this={plot} class="mt-3">
  {#if breakTotals.size}
    <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {#each breakTotals as [label, elapsed] (label)}
        <span class="border-l-2 border-dashed pl-1.5" class:border-accent={label === 'Disconnected'}>
          {label} · {formatChartElapsedTime(elapsed)}
        </span>
      {/each}
    </div>
  {/if}
  {#if filterByMap}
    <p class="text-xs text-muted">
      Map controls the chart range. GPS gaps use the last known location. Chart zoom and pan are disabled.
    </p>
    {#if filterError}<p role="alert" class="text-warning">{filterError}</p>
    {:else if intervals === null}<p role="status">Loading complete track…</p>
    {:else if !intervals.length}<p role="status">
        No ride segments in this map area. Use re-center to show the full route.
      </p>{/if}
    {#if outsideFilter}<p role="status" class="text-xs text-muted">Selected point is outside the map filter.</p>{/if}
  {/if}
  {#if loading && !paintedGroups.size}
    <p class="mt-2 flex flex-row items-center gap-2 text-lg text-muted" role="status">
      <Spinner />
      Loading chart data…
    </p>
  {/if}

  {#if error}<p class="mt-2 text-sm text-warning" role="alert">{error}</p>
    <button
      type="button"
      class="touch-manipulation text-accent"
      onpointerdown={(event) =>
        activateFromPointer(event, () => {
          retryVersion++;
        })}
      onclick={(event) =>
        activateFromKeyboardOrAssistiveClick(event, () => {
          retryVersion++;
        })}>Retry chart data</button
    >{/if}

  {#snippet traces(chartGroup: SessionChartGroup, model: ChartModel)}
    <!-- Separate runs can have identical SVG geometry after break compression or rounding. -->
    {#each chartGroup.fields as field (field.name)}
      {#if isFieldVisible(field.name)}
        {#each model.bands.get(field.name) ?? [] as band, index (index)}
          <path data-history-band d={band} fill={field.color} fill-opacity={inspectionVisible ? 0.2 : 0.1} />
        {/each}
      {/if}
    {/each}
    {#each chartGroup.fields as field (field.name)}
      {@const paths = model.paths.get(field.name) ?? []}
      {#if isFieldVisible(field.name)}
        {#each paths as segment, index (index)}
          <path
            class="telemetry-chart-trace"
            d={segment}
            fill="none"
            stroke={field.color}
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
          />
        {/each}
      {/if}
    {/each}
  {/snippet}

  {#snippet elevationChart()}
    {@const domain = elevation}
    <div
      class="nonselectable-surface"
      id="session-chart-elevation"
      tabindex="-1"
      style="scroll-margin-top: var(--section-header-top)"
    >
      <SectionTitle title="Elevation" detail={elevationUnit} />
      <SessionHistoryPlot
        {...plotOptions}
        axis={elevationAxis}
        title="Elevation"
        gridLines={domain ? elevationTicks.map((tick) => elevationY(tick, domain.min, domain.max, CHART_HEIGHT)) : []}
        tickLabels={elevationTicks.map(formatElevation)}
        readings={elevationReadings}
      >
        {#if elevation}
          <path
            data-elevation-trace
            class="telemetry-chart-trace"
            d={elevationPath(elevation, CHART_WIDTH, CHART_HEIGHT)}
            fill="none"
            stroke={ELEVATION_COLOR}
            stroke-linecap="round"
          />
        {/if}
      </SessionHistoryPlot>
      {#if !elevation}<p class="mt-1 text-xs text-muted">No altitude readings in this range.</p>{/if}
    </div>
  {/snippet}

  {#if hasElevation && !chartGroups.some((group) => group.id === 'speedKph')}
    <div class="mt-3">
      {@render elevationChart()}
    </div>
  {/if}

  <!-- Keep chart frames mounted while range queries replace their data. Removing
       them clamps the page scroll and interrupts captured touch gestures. -->
  {#if fields.length}
    <div class="mt-3 space-y-3">
      {#each fieldGroups as group, groupIndex (groupIndex)}
        {@const nearby = nearbyGroups.has(groupIndex)}
        {@const result = usefulPreview(groupIndex) ?? groupResults.get(groupIndex)}
        {@const painted = result ?? paintedGroups.get(groupIndex)}
        <!-- A pinned point belongs to a time, not a range. During refinement
             keep its preview only while its source snapshot is still current. -->
        {@const readings =
          result ??
          (pinned &&
          painted?.snapshot.historyRevision === metadata.snapshot.historyRevision &&
          painted?.snapshot.committedSampleSequence === metadata.snapshot.committedSampleSequence
            ? painted
            : undefined)}
        <div
          use:observeGroup={groupIndex}
          data-history-group={groupIndex}
          data-history-field-count={group.length}
          class="space-y-3"
        >
          {#if groupLoading.get(groupIndex)}
            <p class="sr-only" role="status">Loading group {groupIndex + 1}…</p>
          {/if}

          {#if groupErrors.get(groupIndex)}
            <p class="text-xs text-warning" role="alert">{groupErrors.get(groupIndex)}</p>
          {/if}

          {#each chartGroupsForRequestGroup(groupIndex) as chartGroup (chartGroup.id)}
            {@const source = overviewGroups.get(groupIndex)}
            {@const full = source ? chartModelFor(chartGroup, source) : undefined}
            {@const current = full && painted === source ? full : chartModelFor(chartGroup, painted)}
            {@const extendsRange = current.range && !coversViewport(current.range, visibleViewport)}
            {@const chartModel =
              extendsRange && full && (showingFullRange || !current.domain || !coverage(current.range))
                ? full
                : current}
            {@const energyResets = (extendsRange && source ? source : painted)?.energyResets}
            {@const range = chartModel.range}
            {@const backdrop = extendsRange && chartModel !== full ? full : undefined}
            {@const extrema = chartExtrema(
              chartGroup,
              (chartModel.padded ? painted : result)?.columns,
              hiddenFields,
              visibleViewport,
              chartIntervals
            )}
            {@const visibleDomain =
              chartModel.padded && extrema ? chartDomainFromExtrema(chartGroup, extrema, units) : chartModel.domain}
            {@const domain = visibleDomain ?? { min: 0, max: 1 }}
            {@const hasColumns = chartModel.hasColumns}
            {@const hasFiniteValues = chartModel.hasFiniteValues}
            {@const allHidden = chartGroup.fields.every((field) => hiddenFields.has(field.name))}
            {@const yTicks = axisTicks(visibleDomain, Y_TICK_COUNT)}
            {@const yTickLabels = yTicks.toReversed()}
            {@const zero = zeroReference(visibleDomain)}
            {@const gridLines = yTicks.map(
              (tick) =>
                CHART_HEIGHT -
                ((tick - domain.min) / Math.max(Number.EPSILON, domain.max - domain.min)) * (CHART_HEIGHT - 4) -
                2
            )}
            {@const unit = chartGroup.unit ? displayUnit(chartGroup.unit, units) : null}
            <div
              class="nonselectable-surface"
              id={'session-chart-' + chartGroup.id}
              tabindex="-1"
              style="scroll-margin-top: var(--section-header-top)"
            >
              <SectionTitle title={chartGroup.title} detail={unit ?? 'value'} />
              {#if chartGroup.id === 'energy'}
                <p class="mt-1 text-xs text-muted">
                  Totals include only recorded increases. <span class="inline-block">Net = consumed − recovered.</span>
                  {#if energyResets?.length}
                    <span class="whitespace-nowrap"
                      ><span aria-hidden="true" class="text-warning">◆</span> Counter reset</span
                    >
                  {/if}
                </p>
              {/if}

              <SessionHistoryPlot
                {...plotOptions}
                axis={nearby || filterByMap ? axis : (settledAxis ?? axis)}
                traceRange={range}
                traceViewBox={range && traceViewBox(range)}
                contextViewBox={backdrop?.domain && chartModel.domain ? fullViewBox : undefined}
                title={chartGroup.title}
                gridLines={zero === null ? gridLines : [...gridLines, CHART_HEIGHT - zero * (CHART_HEIGHT - 4) - 2]}
                tickLabels={yTickLabels.map((tick) => formatTooltipValue(chartGroup.fields[0]!.name, tick))}
                readings={inspection ? chartReadings(readings, chartGroup, domain) : []}
              >
                {#snippet annotations()}
                  {#if energyResets?.length}
                    {#each chartMarkerGroups(energyResets, visibleViewport, width, chartIntervals, metadata.recordingBreaks) as group (group.marker.sequence)}
                      <span
                        role="note"
                        aria-label={`Energy counter reset at ${formatChartElapsedTime(group.marker.elapsedMs, axis.duration)}`}
                        class="pointer-events-none absolute top-0 z-10 -translate-x-1/2 text-xs leading-none text-warning"
                        style:left={`${group.percent}%`}>◆</span
                      >
                    {/each}
                  {/if}
                  {#each visibleTunes as group (group.marker.sequence)}
                    <PressButton
                      aria-label={'Inspect tune at ' + formatChartElapsedTime(group.marker.elapsedMs, 0)}
                      preventPointerDownDefault
                      class="absolute bottom-0 z-40 flex h-7 w-7 -translate-x-1/2 touch-manipulation items-end justify-center text-violet-500"
                      style={'left:' + group.percent + '%'}
                      onactivate={() => ontuneselect(group.marker)}><span aria-hidden="true">◆</span></PressButton
                    >
                  {/each}
                  {#each visibleMarkers as group (group.marker.sequence)}
                    {@const marker = group.marker}
                    {@const label =
                      group.members.length > 1
                        ? `${group.members.length} ride markers, activate repeatedly to cycle through them`
                        : `Select marker at ${(marker.elapsedMs / 1000).toFixed(1)} seconds${marker.location ? '' : ' · No location'}`}
                    <button
                      type="button"
                      aria-label={label}
                      title={label}
                      class="absolute top-0 z-20 h-full w-3 -translate-x-1/2 touch-manipulation border-x border-transparent focus-visible:outline-2 focus-visible:outline-warning"
                      style:left={`${group.percent}%`}
                      onpointerdown={(event) => activateFromPointer(event, () => onmarkerselect(group.members))}
                      onclick={(event) =>
                        activateFromKeyboardOrAssistiveClick(event, () => onmarkerselect(group.members))}
                    >
                      {#if group.members.length > 1}<span
                          class="absolute top-0 left-1/2 -translate-x-1/2 rounded bg-orange-500 px-1 text-[10px] text-black"
                          >{group.members.length}</span
                        >{/if}
                      <span class="mx-auto block h-full w-0.5 bg-orange-500 shadow-[0_0_0_1px_#0008]"></span>
                    </button>
                  {/each}
                  {#each visibleFaults as group (group.marker.sequence)}
                    {@const fault = group.marker}
                    <button
                      type="button"
                      aria-label={`Inspect fault: ${faultLabel(fault.reason, fault.code)}`}
                      title={`${faultLabel(fault.reason, fault.code)}${group.members.length > 1 ? ` · ${group.members.length} faults` : ''}`}
                      class="absolute top-0 z-30 h-full w-5 -translate-x-1/2 touch-manipulation focus-visible:outline-2 focus-visible:outline-danger"
                      style:left={`${group.percent}%`}
                      onpointerdown={(event) => activateFromPointer(event, () => onfaultselect(fault.elapsedMs))}
                      onclick={(event) =>
                        activateFromKeyboardOrAssistiveClick(event, () => onfaultselect(fault.elapsedMs))}
                    >
                      <span
                        class="absolute top-0 left-1/2 -translate-x-1/2 rounded bg-danger px-1 text-[10px] font-bold text-canvas"
                        >{group.members.length > 1 ? group.members.length : '!'}</span
                      >
                      <span class="mx-auto block h-full w-0.5 bg-danger"></span>
                    </button>
                  {/each}
                {/snippet}
                {#snippet context()}
                  {#if backdrop?.domain}
                    <g transform={traceScale(backdrop.domain, domain)}>
                      {@render traces(chartGroup, backdrop)}
                    </g>
                  {/if}
                {/snippet}
                <g transform={chartModel.domain ? traceScale(chartModel.domain, domain) : undefined}>
                  {@render traces(chartGroup, chartModel)}
                </g>
              </SessionHistoryPlot>
              <p class="mt-1 min-h-4 text-xs text-muted">
                {#if allHidden}All lines hidden.
                {:else if !hasColumns || !result}Loading readings…
                {:else if !hasFiniteValues}No readings in this range.
                {/if}
              </p>

              <div class="mt-1 flex justify-end gap-4 text-xs text-muted" aria-label={`${chartGroup.title} range`}>
                {#if chartShowsMinimum(chartGroup)}
                  <span
                    >Min <strong class="font-mono font-medium text-foreground"
                      >{extrema
                        ? formatTooltipValue(chartGroup.fields[0]!.name, extrema.min)
                        : '—'}{#if extrema && unit && chartGroup.fields[0]!.format !== 'percent'}
                        {` ${unit}`}{/if}</strong
                    ></span
                  >
                {/if}
                <span
                  >Max <strong class="font-mono font-medium text-foreground"
                    >{extrema
                      ? formatTooltipValue(chartGroup.fields[0]!.name, extrema.max)
                      : '—'}{#if extrema && unit && chartGroup.fields[0]!.format !== 'percent'}
                      {` ${unit}`}{/if}</strong
                  ></span
                >
              </div>

              {#if chartGroup.fields.length > 1}
                <div class="mt-2 flex flex-wrap gap-x-3 gap-y-1" role="group" aria-label={`${chartGroup.title} series`}>
                  {#each chartGroup.fields as field (field.name)}
                    {@const visible = isFieldVisible(field.name)}
                    <button
                      type="button"
                      class={`flex touch-manipulation items-center gap-1.5 rounded px-1 py-0.5 text-xs ${
                        visible ? 'text-foreground' : 'text-muted line-through'
                      }`}
                      aria-pressed={visible}
                      aria-label={`${visible ? 'Hide' : 'Show'} ${field.displayName} line`}
                      onpointerdown={(event) => activateFromPointer(event, () => toggleField(field.name))}
                      onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => toggleField(field.name))}
                    >
                      <span
                        class="inline-block size-2.5 rounded-full"
                        style={`background-color: ${field.color}`}
                        aria-hidden="true"
                      ></span>
                      <span>{field.displayName}</span>
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
            {#if hasElevation && chartGroup.id === 'speedKph'}
              {@render elevationChart()}
            {/if}
          {/each}
        </div>
      {/each}
    </div>
  {:else if !loading && !filterByMap}<p class="mt-2 text-sm text-muted">No recorded readings available.</p>{/if}
</div>

{#if (isZoomed && !filterByMap) || (pinned && inspectionVisible)}
  <div
    data-chart-controls
    class="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 ml-auto flex max-w-xl items-center justify-end gap-2"
    style="visibility: var(--app-floating-controls-visibility, visible)"
  >
    {#if isZoomed && !filterByMap}
      <ChartTimeline
        range={compactViewport(visibleViewport, metadata.recordingBreaks)}
        duration={compactDuration}
        labels={visibleViewport}
        {overview}
        onchange={changeTimeline}
        onreset={reset}
        onclear={pinned && inspectionVisible ? dismissInspection : undefined}
      />
    {:else}
      {#if !filterByMap}
        <span class="hidden rounded-full bg-surface px-3 py-1 text-xs text-muted shadow-sm pointer-coarse:inline"
          >Double-tap or pinch to zoom</span
        >
      {/if}
      <PressButton
        class="pointer-events-auto min-h-11 shrink-0 rounded-full border border-outline bg-surface px-4 text-sm shadow-lg"
        onactivate={dismissInspection}
      >
        Clear point
      </PressButton>
    {/if}
  </div>
{/if}
