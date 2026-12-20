<script lang="ts">
  import { untrack } from 'svelte';
  import {
    defaultUnitPreferences,
    type SessionMetadata,
    type SessionLocationPoint,
    type RideStats,
  } from '$lib/backend/contract';
  import { backendState } from '$lib/backend/state.svelte';
  import {
    formatDistanceM,
    formatDuration,
    formatSpeedKph,
    formatTemperatureC,
    displayMeasurement,
    displayUnit,
  } from '../measurements/format';
  import PressButton from '$lib/ui/PressButton.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import { sessionChartGroups } from './session-fields';
  import { efficiency, elevationChange, timeRange } from './ride-summary';

  let {
    metadata,
    track,
    filterByMap,
  }: { metadata: SessionMetadata; track: SessionLocationPoint[][] | null; filterByMap: boolean } = $props();
  const summary = $derived(metadata.summary);
  const units = $derived(backendState.settings?.unitPreferences ?? defaultUnitPreferences);
  let expanded = $state(untrack(() => summary.state !== 'active'));
  const snapshot = $derived(JSON.stringify([summary.sessionId, metadata.snapshot]));
  let loaded = $state.raw<{ key: string; stats: RideStats } | null>(null);
  let failed = $state(false);
  let retry = $state(0);
  const stats = $derived(loaded?.key === snapshot ? loaded.stats : null);
  // Keep the rows in place during live refreshes, but never mix readings from two snapshots.
  const layout = $derived(stats ?? (summary.state === 'active' && !failed ? loaded?.stats : null));
  const groups = $derived(sessionChartGroups(metadata.fields));
  const elevations = $derived(elevationChange(track));
  const net = $derived(
    stats?.consumedWh != null && stats.recoveredWh != null ? stats.consumedWh - stats.recoveredWh : null
  );

  $effect(() => {
    void retry;
    if (!expanded || stats || !summary.sampleCount) return;
    const key = snapshot;
    const controller = backendState.createSessionReviewController(untrack(() => metadata));
    let active = true;
    failed = false;
    void controller.loadRideStats().then(
      (result) => {
        if (active) loaded = { key, stats: result.stats };
      },
      () => {
        if (active) failed = true;
      }
    );
    return () => {
      active = false;
      controller.dispose();
    };
  });

  function inspect(id: string) {
    const chart = document.getElementById('session-chart-' + id);
    chart?.focus({ preventScroll: true });
    chart?.scrollIntoView({ block: 'start' });
  }
  function number(value: number | null | undefined, unit: string, digits = 1) {
    return value == null ? '—' : `${value.toFixed(digits)} ${unit}`;
  }
  function endpoint(first: number | null | undefined, last: number | null | undefined, unit: string) {
    if (first == null || last == null) return '—';
    const fmt = (value: number) => (unit === '%' ? Math.round(value * 100) + '%' : value.toFixed(1));
    return `${fmt(first)} → ${fmt(last)}${unit === '%' ? '' : ' V'}`;
  }
  function altitude(value: number) {
    return number(displayMeasurement(value, 'm', units), displayUnit('m', units), 0);
  }
</script>

{#snippet metric(label: string, value: string, id?: string)}
  {@const title = id === 'elevation' ? 'Elevation' : groups.find((g) => g.id === id)?.title}
  {#snippet content()}
    <span class="flex w-full items-center justify-between gap-1 text-xs font-normal text-muted">
      {label}
      {#if title}<Icon name="chevron-right" class="shrink-0" />{/if}
    </span>
    <span class="max-w-full text-base font-semibold tabular-nums">{value}</span>
  {/snippet}
  {#if title && id}
    <PressButton
      preventPointerDownDefault
      aria-label={label + ', ' + value + ', view ' + title + ' chart'}
      class="metric touch-pan-y rounded text-left hover:bg-elevated"
      onactivate={() => inspect(id)}
    >
      {@render content()}
    </PressButton>
  {:else}
    <div class="metric">{@render content()}</div>
  {/if}
{/snippet}

<section aria-label="Ride summary" class="summary rounded-lg border border-outline bg-surface px-2 pb-2">
  <h2>
    <PressButton
      aria-expanded={expanded}
      aria-labelledby="ride-summary-title ride-summary-action"
      aria-describedby="ride-summary-times"
      class="flex min-h-11 w-full touch-pan-y flex-wrap items-center justify-between gap-2 rounded px-1 py-2 text-left hover:bg-elevated"
      onactivate={() => {
        expanded = !expanded;
      }}
    >
      <span class="min-w-0 flex-[1_1_8rem]">
        <span id="ride-summary-title" class="block text-base font-semibold">Ride summary</span>
        <span id="ride-summary-times" class="block text-xs text-balance text-muted"
          >{timeRange(summary.startedAt, summary.endedAt)}</span
        >
      </span>
      <span
        id="ride-summary-action"
        class="flex items-center gap-1 rounded border border-outline px-3 py-1.5 text-sm font-medium"
      >
        {expanded ? 'Collapse' : 'Expand'}
        <Icon name="chevron-down" class={expanded ? 'rotate-180 text-base' : 'text-base'} />
      </span>
    </PressButton>
  </h2>
  {#if filterByMap}<p class="px-1 text-xs text-muted">Whole ride · Map filter applies to charts only</p>{/if}
  <div class="metrics">
    {@render metric('Distance', formatDistanceM(summary.distanceM, units.distance))}
    {@render metric(
      'Max speed',
      formatSpeedKph(summary.maxSpeedMps == null ? null : summary.maxSpeedMps * 3.6, units.speed),
      'speedKph'
    )}
    {@render metric('Ride time', formatDuration(summary.ridingElapsedMs))}
    {@render metric('Total time', formatDuration(summary.totalElapsedMs))}
    {#if expanded}
      {@render metric('Avg ride speed', formatSpeedKph(stats?.averageSpeedKph, units.speed), 'speedKph')}
      {@render metric('Samples', summary.sampleCount.toLocaleString())}
      {#if elevations}
        {@render metric('Est. ascent', altitude(elevations.gain), 'elevation')}
        {@render metric('Est. descent', altitude(elevations.loss), 'elevation')}
      {/if}
    {/if}
  </div>
  {#if expanded}
    {#if failed}
      <div class="flex items-center justify-between gap-2 px-1 text-sm">
        <p role="alert" class="text-warning">Extra ride stats unavailable.</p>
        <PressButton
          class="min-h-11 touch-manipulation px-2 text-accent"
          onactivate={() => {
            retry++;
          }}>Retry</PressButton
        >
      </div>
    {:else if !stats && summary.sampleCount}
      <p role="status" class:sr-only={layout != null} class="px-1 py-2 text-xs text-muted">Loading ride stats…</p>
    {/if}
    <div class="metrics divider">
      {#if layout?.firstBatteryLevel != null}{@render metric(
          'Est. battery',
          endpoint(stats?.firstBatteryLevel, stats?.lastBatteryLevel, '%'),
          'estimatedBatteryLevel'
        )}{/if}
      {#if layout?.firstVoltageV != null}
        {@render metric('Pack voltage', endpoint(stats?.firstVoltageV, stats?.lastVoltageV, 'V'), 'voltage')}
      {/if}
      {@render metric(
        'Max duty',
        summary.maxDutyCycle == null ? '—' : (summary.maxDutyCycle * 100).toFixed(1) + '%',
        'load'
      )}
      {#if layout?.firstVoltageV != null}
        {@render metric('Min voltage', number(stats?.minVoltageV, 'V'), 'voltage')}
      {/if}
    </div>
    {#if layout}
      {@const hasNet = layout.consumedWh != null && layout.recoveredWh != null}
      {#if layout.consumedWh != null || layout.recoveredWh != null}
        <div class="metrics divider">
          {#if layout.consumedWh != null}{@render metric('Consumed', number(stats?.consumedWh, 'Wh'), 'energy')}{/if}
          {#if layout.recoveredWh != null}{@render metric('Recovered', number(stats?.recoveredWh, 'Wh'), 'energy')}{/if}
          {#if hasNet}{@render metric('Net energy', number(net, 'Wh'), 'energy')}{/if}
          {#if hasNet}{@render metric('Efficiency', efficiency(net, summary.distanceM, units.distance), 'energy')}{/if}
        </div>
      {/if}
      {#if layout.maxMotorTempC != null || layout.maxControllerTempC != null || layout.peakDrawW != null}
        <div class="metrics divider">
          {#if layout.maxControllerTempC != null}{@render metric(
              'Max controller temp',
              formatTemperatureC(stats?.maxControllerTempC, units.temperature),
              'temperature'
            )}{/if}
          {#if layout.maxMotorTempC != null}{@render metric(
              'Max motor temp',
              formatTemperatureC(stats?.maxMotorTempC, units.temperature),
              'temperature'
            )}{/if}
          {#if layout.peakDrawW != null}{@render metric('Peak draw', number(stats?.peakDrawW, 'W', 0))}{/if}
          {#if layout.peakRegenW != null}{@render metric('Peak regen', number(stats?.peakRegenW, 'W', 0))}{/if}
        </div>
      {/if}
    {/if}
    {@const reduced = metadata.prune.targetResolutionSeconds != null}
    {@const gaps =
      summary.integrity !== 'complete' ||
      metadata.recordingBreaks.length ||
      ['partial', 'interrupted', 'failed'].includes(summary.state)}
    {#if reduced || gaps}
      <div class="divider flex flex-wrap justify-between gap-1 px-1 text-xs text-muted">
        {#if reduced}<span>Estimates from reduced data</span>{/if}
        {#if gaps}<span>Recording has gaps</span>{/if}
      </div>
    {/if}
  {/if}
</section>

<style>
  .summary {
    container-type: inline-size;
    overflow-wrap: anywhere;
  }
  .metrics :global(.metric) {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0.25rem;
  }
  .metrics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 1rem;
  }
  .divider {
    margin-top: 0.375rem;
    border-top: 1px solid var(--app-outline);
    padding-top: 0.375rem;
  }
  @container (width < 19rem) {
    .metrics {
      column-gap: 0.5rem;
    }
  }
  @container (width < 16rem) {
    .metrics {
      grid-template-columns: 1fr;
    }
  }
  @container (width >= 40rem) {
    .metrics {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
</style>
