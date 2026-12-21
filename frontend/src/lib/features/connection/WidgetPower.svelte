<script lang="ts">
  import type { ChargeActivity } from './charge-activity.svelte';
  import { onMount } from 'svelte';
  import { activateFromPointer, activateFromKeyboardOrAssistiveClick } from '$lib/ui/activation';
  import type { LiveSample, BatteryEstimate, BatteryWarning } from '../../backend/contract';
  import { colorForBattery } from './gauge-colors';
  import { batteryPresentation, batteryWarningLabel, type BmsReadings } from './battery';
  import BatterySetupWarning from './BatterySetupWarning.svelte';
  import GaugeBar from './WidgetBar.svelte';

  let {
    sample,
    idPrefix = 'power',
    estimate,
    activity = null,
    warning = null,
    bms = null,
    savedBoard = false,
    dashboard = false,
    expanded = false,
    onconfigure,
    onbms,
  }: {
    idPrefix?: string;
    activity?: ChargeActivity;
    warning?: BatteryWarning | null;
    bms?: BmsReadings;
    savedBoard?: boolean;
    dashboard?: boolean;
    expanded?: boolean;
    onbms?: (trigger: HTMLButtonElement) => void;
    onconfigure?: (trigger: HTMLButtonElement) => void;
    sample: LiveSample | null | undefined;
    estimate: BatteryEstimate | null | undefined;
  } = $props();

  let bmsButton = $state<HTMLButtonElement>();
  let activationFrame: number | undefined;
  onMount(() => () => {
    if (activationFrame !== undefined) cancelAnimationFrame(activationFrame);
  });

  function openBmsFromPointer() {
    if (activationFrame !== undefined) return;
    // Let synthesized touch mouse events finish before the overlay takes focus.
    activationFrame = requestAnimationFrame(() => {
      activationFrame = undefined;
      if (bmsButton) onbms?.(bmsButton);
    });
  }

  const labelValues = Array.from({ length: 6 }, (_, index) => index * 20);

  const warningLabel = $derived(batteryWarningLabel(warning, bms));
  const compactWarning = $derived(dashboard && !expanded ? batteryWarningLabel(warning, bms, true) : null);
  const high = $derived(warning === 'overVoltage' || !!bms?.highCell);
  const label = $derived(warningLabel ? null : activity);
  const pack = $derived(bms?.pack?.volts ?? sample?.packVoltageV);
  const source = $derived(bms?.pack ? 'BMS' : 'VESC');
  const average = $derived(
    bms?.pack?.average ?? (pack != null && estimate?.seriesCount ? pack / estimate.seriesCount : null)
  );
  const current = $derived(
    bms?.current != null && (bms.charging || activity === 'Charge cycling') ? `${bms.current.toFixed(2)} A` : null
  );
  const fill = $derived(
    warningLabel
      ? 'bg-warning'
      : label
        ? 'animate-[battery-charging-pulse_2s_ease-in-out_infinite_alternate] bg-linear-to-r from-teal-700 via-emerald-500 to-teal-700 bg-[length:200%_100%] motion-reduce:animate-none'
        : 'bg-[var(--battery-color)]'
  );
  const battery = $derived(batteryPresentation(estimate, sample?.batteryLevel, savedBoard));
  const batteryMismatch = $derived(savedBoard && estimate?.unavailableReason === 'series_mismatch');
  const batteryPercent = $derived(battery.percent);
  const batteryColor = $derived(colorForBattery(batteryPercent));
</script>

{#if dashboard}
  <section
    class:battery-warning={!!warningLabel}
    class:over-voltage={high}
    class="dashboard-power h-full min-h-0 w-full"
    aria-labelledby={`${idPrefix}-title`}
  >
    <div
      class="power-content"
      class:expanded
      class:multiple={!!warningLabel && (!!bms?.highCell || !!bms?.overcurrent || activity === 'Charge cycling')}
    >
      <div class="power-labels">
        <h2 id={`${idPrefix}-title`} class="live-widget-title" class:text-accent={!!label}>
          {#if warningLabel}<span class="battery-alert-label" role="status" aria-label={warningLabel}
              ><span class="i-lucide-triangle-alert shrink-0" aria-hidden="true"></span>{compactWarning ??
                warningLabel}</span
            >{:else}{label ?? 'Battery'}{/if}
        </h2>
        <span class="pack-voltage">{source} {pack == null ? '—' : `${pack.toFixed(1)} V`}</span>
        {#if warningLabel && activity === 'Charge cycling'}<span class="text-warning">{activity}</span>{/if}
        {#if current}<span class="charge-current">{current}</span>{/if}
      </div>
      <p class="power-value font-mono font-semibold tabular-nums" class:setup-mismatch={batteryMismatch}>
        {batteryMismatch ? 'Setup mismatch' : batteryPercent == null ? '—' : `${batteryPercent.toFixed(0)}%`}
      </p>
      <div class="power-bar">
        <GaugeBar
          value={batteryPercent}
          maximum={100}
          ariaLabel={battery.label}
          ariaValueText={batteryPercent == null ? 'Unavailable' : `${batteryPercent.toFixed(0)} percent`}
          showLabels={false}
          showTicks={false}
          heightClass="h-full min-h-[6px]"
          fillClass={fill}
          fillStyle={`--battery-color: ${batteryColor}`}
        />
      </div>
      <div class="power-scale text-muted" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
    </div>
  </section>
{:else}
  <section
    class:battery-warning={!!warningLabel}
    class:over-voltage={high}
    class:with-bms={!!onbms}
    class="relative flex h-full min-h-0 flex-col overflow-hidden"
    aria-labelledby={`${idPrefix}-title`}
  >
    {#if onbms}
      <button
        type="button"
        class="press-feedback-none absolute inset-0 z-10 touch-manipulation rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent data-[pointer-pressed]:inset-ring-2 data-[pointer-pressed]:inset-ring-accent/50"
        bind:this={bmsButton}
        aria-label="Open battery management system"
        onpointerdown={(event) => activateFromPointer(event, openBmsFromPointer)}
        onclick={(event) =>
          activateFromKeyboardOrAssistiveClick(event, () => {
            if (bmsButton) onbms?.(bmsButton);
          })}
      ></button>
    {/if}
    <div class="power-heading mb-3 flex shrink-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2
        id={`${idPrefix}-title`}
        class="text-xs font-semibold tracking-[0.16em] text-muted uppercase tall:text-sm taller:text-base"
      >
        {#if warningLabel}<span class="battery-alert-label" role="status"
            ><span class="i-lucide-triangle-alert shrink-0" aria-hidden="true"></span>{warningLabel}</span
          >{:else if label}<span class="inline-flex items-center gap-1 text-accent">
            <span class={label === 'Balancing' ? 'i-lucide-sliders-horizontal' : 'i-lucide-zap'} aria-hidden="true"
            ></span>
            {label}
          </span>{:else}Battery{/if}
      </h2>
      <span
        class:text-muted={pack == null}
        class:text-foreground={pack != null}
        class="font-mono text-sm font-semibold tabular-nums"
      >
        {#if pack == null}
          —
        {:else}
          <span class="text-xs text-muted uppercase tall:text-xs taller:text-sm">{source}</span>
          <span>{pack.toFixed(bms?.pack ? 2 : 1)} V</span>
          {#if average != null}
            <span class="text-xs text-muted uppercase tall:text-xs taller:text-sm">Avg cell</span>
            <span style:color={batteryPercent == null ? undefined : batteryColor}>
              {average.toFixed(2)} V
            </span>
          {/if}
        {/if}
      </span>
    </div>

    {#if current || bms?.highCell || (warning && bms?.pack) || (warningLabel && activity === 'Charge cycling')}
      <div class="mb-1 flex flex-wrap gap-x-3 text-xs tabular-nums">
        {#if warning && bms?.pack && sample?.packVoltageV != null}<span
            >Controller {sample.packVoltageV.toFixed(2)} V</span
          >{/if}
        {#if bms?.highCell}<span class="text-warning"
            >Cell {bms.highCell.number} · {bms.highCell.volts.toFixed(3)} V</span
          >{/if}
        {#if warningLabel && activity === 'Charge cycling'}<span class="text-warning">{activity}</span>{/if}
        {#if current}<span>BMS current {current}</span>{/if}
      </div>
    {/if}
    {#if batteryMismatch}<p class="mb-2 text-xs text-warning" role="status">Battery setup mismatch</p>{/if}
    <div class="flex min-h-0 flex-1 items-start gap-1">
      <div class="min-w-0 flex-1">
        <GaugeBar
          value={batteryPercent}
          maximum={100}
          detail={batteryPercent == null ? '—' : `${batteryPercent.toFixed(0)}%`}
          detailClass={batteryPercent == null ? 'text-muted' : ''}
          ariaLabel={battery.label}
          ariaValueText={batteryPercent == null ? 'Unavailable' : `${batteryPercent.toFixed(0)} percent`}
          showLabels
          tickValues={labelValues}
          format={(value) => `${value}%`}
          heightClass="h-5"
          fillClass={fill}
          fillStyle={`--battery-color: ${batteryColor}`}
        />
      </div>
      {#if battery.needsSetup && onconfigure}
        <div class="relative z-20"><BatterySetupWarning {onconfigure} /></div>
      {/if}
    </div>
  </section>
{/if}

<style>
  .with-bms {
    padding: 0.375rem;
  }

  .battery-alert-label {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    color: var(--color-warning);
  }
  .battery-warning .power-heading h2 {
    font-size: 0.75rem;
    letter-spacing: 0.08em;
  }
  .battery-warning .pack-voltage,
  .battery-warning .power-heading > span,
  .battery-warning .power-heading > span :global(span) {
    color: var(--color-warning) !important;
  }
  .battery-warning :global([role='progressbar']) {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-warning) 45%, transparent);
  }
  .battery-warning :global([role='progressbar'])::after {
    content: '';
    animation: battery-warning-breathe 3s ease-in-out infinite;
    position: absolute;
    inset: 0;
    z-index: 20;
    pointer-events: none;
    border-radius: inherit;
    box-shadow: inset 0 0 0 2px var(--color-warning);
  }
  .over-voltage :global([role='progressbar'])::after {
    background: repeating-linear-gradient(
      135deg,
      transparent 0 6px,
      color-mix(in srgb, var(--color-on-warning) 40%, transparent) 6px 10px
    );
  }
  @keyframes battery-warning-breathe {
    0%,
    100% {
      opacity: 0.5;
    }
    50% {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .battery-warning :global([role='progressbar'])::after {
      animation: none;
    }
  }
  .dashboard-power {
    container: dashboard-power / size;
  }
  .power-content {
    display: flex;
    height: 100%;
    min-height: 0;
    flex-direction: column;
    justify-content: center;
  }
  .power-labels {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0 0.5rem;
    font-size: 10px;
    line-height: 12px;
  }
  .power-labels h2 {
    font-weight: 600;
    text-transform: uppercase;
    color: var(--color-muted);
  }
  .charge-current,
  .pack-voltage,
  .power-scale {
    display: none;
  }
  .power-value {
    font-size: 14px;
    line-height: 20px;
  }
  .power-value.setup-mismatch {
    font-size: 12px;
    line-height: 1.2;
    color: var(--color-warning);
  }
  .power-bar {
    height: 6px;
    flex-shrink: 0;
  }
  .power-bar :global(> div),
  .power-bar :global(> div > div) {
    height: 100%;
  }
  @container dashboard-power (min-height: 65px) {
    .power-value {
      font-size: 20px;
      line-height: 28px;
    }
    .power-bar {
      height: 10px;
    }
  }
  @container dashboard-power (min-height: 120px) {
    .charge-current {
      display: inline;
    }
  }
  @container dashboard-power (min-height: 90px) {
    .pack-voltage {
      display: inline;
      white-space: nowrap;
    }
  }
  @container dashboard-power (min-width: 160px) and (min-height: 65px) {
    .power-scale {
      display: flex;
      justify-content: space-between;
      margin-top: 2px;
      font-size: 9px;
      line-height: 11px;
    }
  }
  @container dashboard-power (min-width: 240px) and (min-height: 90px) {
    .power-bar {
      height: 16px;
    }
  }

  @container dashboard-power (min-width: 120px) and (min-height: 65px) {
    .power-content.expanded {
      justify-content: space-evenly;
    }
    .expanded .power-value {
      font-size: clamp(20px, min(32cqh, 20cqi), 56px);
      line-height: 1.15;
    }
    .expanded .power-bar {
      height: clamp(10px, 15cqh, 24px);
    }
  }

  .multiple .power-scale {
    display: none;
  }
  .multiple .power-value {
    font-size: 12px;
    line-height: 14px;
  }
  .multiple:not(.expanded) .power-labels {
    font-size: 9px;
    line-height: 10px;
  }
  .multiple:not(.expanded) h2 {
    font: inherit;
  }
  @media (max-height: 40rem) {
    .with-bms {
      padding-block: 0;
    }

    .power-heading {
      margin-bottom: 0.25rem;
    }
  }

  @keyframes -global-battery-charging-pulse {
    from {
      background-position: 100% 0;
    }
    to {
      background-position: 0 0;
    }
  }
</style>
