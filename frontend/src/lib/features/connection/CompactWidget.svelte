<script lang="ts">
  import type { LiveWidgetField, UnitPreferences } from '$lib/backend/contract';
  import { backendState } from '$lib/backend/state.svelte';
  import { activateFromPointer, activateFromKeyboardOrAssistiveClick } from '$lib/ui/activation';
  import { holdToConfigure } from './hold-to-configure';
  import { previewTuneLabel, type DashboardConnection, type PreviewInteractions } from './dashboard-preview';
  import { isLighting, lightingBox, exampleLightingBox } from './lighting';
  import { liveValueCatalog } from './live-values';
  import { createThemeToggle } from './theme-toggle.svelte';
  import ThemeToggleDisplay from './ThemeToggleDisplay.svelte';
  import LightingDisplay from './LightingDisplay.svelte';
  import LiveNumber from './LiveNumber.svelte';

  let {
    field,
    connection,
    units,
    nowMs,
    tuneLabel = 'Unknown',
    onTunes,
    preview = false,
    previewInteractions,
    compact = true,
    live,
    passive = false,
  }: {
    field: LiveWidgetField;
    connection: DashboardConnection;
    units: UnitPreferences;
    nowMs: number;
    tuneLabel?: string;
    onTunes?: () => void;
    preview?: boolean;
    previewInteractions?: PreviewInteractions;
    compact?: boolean;
    passive?: boolean;
    live?: {
      slot: number;
      connectionKey: string;
      open: (button: HTMLButtonElement) => void;
      alternateDistance: LiveWidgetField | null;
      toggleDistance: () => Promise<void>;
      toggling: boolean;
      busy: boolean;
    };
  } = $props();
  const appearance = createThemeToggle(() => field === 'themeToggle');
  const name = $derived(liveValueCatalog[field].name);
  const isTune = $derived(field === 'currentTune');
  const canOpenTunes = $derived(isTune && !preview && !!onTunes);
  const displayedTune = $derived(preview ? previewTuneLabel : tuneLabel);
  const lighting = $derived(
    isLighting(field)
      ? preview && previewInteractions
        ? exampleLightingBox(previewInteractions.lighting[field])
        : lightingBox(connection, field)
      : null
  );
  const action = $derived(isTune || field === 'themeToggle' || !!lighting);
  const alternateDistance = $derived(live?.alternateDistance);
  let button = $state<HTMLButtonElement>()!;
  let toggling = $state(false);
  let error = $state(false);
  const blocked = $derived(preview && !previewInteractions);
  const attributes = $derived({
    role: lighting && (lighting.checked != null || !live) ? ('switch' as const) : undefined,
    'aria-checked': lighting ? (lighting.checked ?? (live ? undefined : false)) : undefined,
    'aria-pressed': field === 'themeToggle' ? appearance.theme === 'dark' : undefined,
    'aria-label': isTune ? `${name}: ${displayedTune}` : name,
    'aria-busy':
      field === 'themeToggle'
        ? appearance.pending
        : lighting
          ? lighting.pending || toggling
          : alternateDistance
            ? live?.toggling
            : undefined,
    'aria-disabled': isTune
      ? !canOpenTunes
      : field === 'themeToggle'
        ? blocked || appearance.disabled
        : lighting
          ? blocked || lighting.disabled || toggling || (!preview && backendState.busy)
          : alternateDistance
            ? live?.toggling || live?.busy || (!preview && backendState.busy)
            : undefined,
  });
  async function tap() {
    if (passive || attributes['aria-disabled']) return;
    if (isTune) onTunes?.();
    else if (field === 'themeToggle') await appearance.toggle();
    else if (alternateDistance) await live?.toggleDistance();
    else if (lighting && isLighting(field)) {
      if (preview) {
        previewInteractions?.toggleLighting(field);
        return;
      }
      toggling = true;
      try {
        error = !(await backendState.setRefloatControl(field, !lighting.checked));
      } finally {
        toggling = false;
      }
    }
  }
</script>

{#snippet content()}
  {#if field === 'empty'}
    <span class="flex items-center justify-center text-xs text-muted">Hold to set</span>
  {:else if isTune}
    <span class="live-widget-title block">{compact ? 'Tune' : name}</span>
    <span
      class="block w-full truncate text-sm font-semibold text-accent"
      style:font-size={preview && !live ? 'clamp(0.6875rem, 17cqw, 0.875rem)' : undefined}
      title={displayedTune}>{displayedTune}</span
    >
  {:else if field === 'themeToggle'}
    <ThemeToggleDisplay theme={appearance.theme} pending={appearance.pending} failed={appearance.failed} />
  {:else if lighting && isLighting(field)}
    <LightingDisplay {field} {lighting} {toggling} expanded={!compact} />
  {:else}
    <LiveNumber
      {field}
      sample={connection.latestSample}
      {units}
      estimatedLevel={connection.batteryEstimate.level}
      bms={connection.state === 'ready' ? connection.bms : null}
      {nowMs}
      location={connection.state === 'ready' ? connection.latestLocation : null}
      prominent={!compact}
      compact={!live && compact}
      showUnavailable={passive}
      inheritColor={!live && !passive}
    />
  {/if}
{/snippet}
{#if live}
  {@const slot = live.slot}
  {@const connectionKey = live.connectionKey}
  <div class="min-w-0">
    <button
      bind:this={button}
      use:holdToConfigure={{
        key: `${slot}:${field}:${connectionKey}`,
        onhold: () => live?.open(button),
        ontap: tap,
      }}
      type="button"
      {...attributes}
      aria-label={action
        ? attributes['aria-label']
        : alternateDistance
          ? `Box ${slot + 1}: ${name}`
          : `Choose value for box ${slot + 1}: ${name}`}
      aria-describedby={`live-number-${slot} live-box-help-${slot}`}
      aria-keyshortcuts="Shift+Enter"
      class="live-value-button flex h-14 w-full min-w-0 touch-pan-y items-center justify-center rounded-lg border border-outline bg-surface px-1 py-1.5 text-center select-none focus-visible:outline-2 focus-visible:outline-accent"
      onclick={(event) =>
        activateFromKeyboardOrAssistiveClick(event, () => (action || alternateDistance ? tap() : live?.open(button)))}
      onkeydown={(event) => {
        if ((isTune || field === 'themeToggle') && event.repeat && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          return;
        }
        if (
          (event.key === 'Enter' && event.shiftKey) ||
          event.key === 'ContextMenu' ||
          (event.key === 'F10' && event.shiftKey)
        ) {
          event.preventDefault();
          if (!event.repeat) live?.open(button);
        }
      }}
    >
      <div
        class="[container-type:inline-size] w-full min-w-0"
        id={`live-number-${slot}`}
        role="group"
        aria-label={liveValueCatalog[field].name}
      >
        {@render content()}
      </div>
    </button>
    <span id={`live-box-help-${slot}`} class="sr-only"
      >Hold to configure. Shift+Enter opens configuration.{alternateDistance
        ? ` Tap or press Enter to switch to ${liveValueCatalog[alternateDistance].name}.`
        : canOpenTunes
          ? ' Tap or press Enter to open Tunes.'
          : lighting || field === 'themeToggle'
            ? ' Tap or press Enter to toggle.'
            : ''}</span
    >
    {#if action || alternateDistance}
      <button
        type="button"
        class="sr-only focus:not-sr-only focus:bg-surface"
        aria-label={`Configure box ${slot + 1}: ${liveValueCatalog[field].name}`}
        onpointerdown={(event) => activateFromPointer(event, () => live?.open(button))}
        onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => live?.open(button))}>Configure</button
      >
    {/if}
  </div>
{:else if !action || passive || (lighting && blocked)}
  {@render content()}
{:else}
  <button
    type="button"
    {...attributes}
    disabled={!lighting && attributes['aria-disabled']}
    class={`min-h-11 w-full touch-pan-y rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${lighting ? (compact ? 'p-0' : 'p-2') : 'flex h-full min-w-0 flex-col items-center justify-center gap-0.5 px-1'}`}
    onpointerdown={(e) => activateFromPointer(e, tap)}
    onclick={(e) => activateFromKeyboardOrAssistiveClick(e, tap)}
    onkeydown={(e) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
    }}>{@render content()}</button
  >
{/if}
{#if error && lighting}<p role="alert" class="text-xs text-warning">Could not change lights. Try again.</p>{/if}

<style>
  @container live-gauge (max-height: 17rem) or (max-width: 18rem) {
    .live-value-button {
      height: 2.75rem;
      padding-block: 0;
    }
    .live-value-button :global(.live-widget-title) {
      line-height: 11px;
    }
    .live-value-button :global(.font-mono) {
      line-height: 1.25;
    }
  }
</style>
