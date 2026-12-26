<script lang="ts">
  import {
    dashboardCatalog,
    MAX_DASHBOARD_WIDGETS,
    type DashboardWidget,
    type LiveWidgetField,
    type UnitPreferences,
  } from '$lib/backend/contract';
  import { activateFromPointer, activateFromKeyboardOrAssistiveClick } from '$lib/ui/activation';
  import CompactWidget from './CompactWidget.svelte';
  import CustomWidget from './CustomWidget.svelte';
  import type { DashboardConnection, PreviewInteractions } from './dashboard-preview';
  import type { LiveHistory } from './live-history';
  import { liveField, pickerGroups } from './widget-catalog';

  const empty = dashboardCatalog.slots.empty;
  const emptyText = `${empty.name} ${empty.label}`.toLocaleLowerCase();
  let {
    connection,
    units,
    nowMs,
    mode,
  }: {
    connection: DashboardConnection;
    units: UnitPreferences;
    nowMs: number;
    mode:
      | { kind: 'custom'; full: boolean; history: LiveHistory; onchoose: (widget: DashboardWidget) => void }
      | {
          kind: 'live';
          selected: LiveWidgetField;
          tuneLabel?: string;
          busy: boolean;
          error: string | null;
          preview: boolean;
          previewInteractions?: PreviewInteractions;
          onselect: (field: LiveWidgetField, keyboard: boolean) => void;
        };
  } = $props();
  const live = $derived(mode.kind === 'live' ? mode : null);
  const disabled = $derived(mode.kind === 'custom' ? mode.full : mode.busy);
  function choose(widget: DashboardWidget, keyboard: boolean) {
    if (mode.kind === 'custom') mode.onchoose(widget);
    else {
      const field = liveField(widget);
      if (field) mode.onselect(field, keyboard);
    }
  }
  let query = $state('');
  let browseAll = $state(false);
  const groups = $derived(pickerGroups(query, !!live || browseAll, !!live));
</script>

<label class="mb-4 block shrink-0 text-sm font-semibold" class:mt-4={!!live}
  >{live ? 'Find a value or control' : 'Find a value or widget'}
  <input
    type="search"
    maxlength="128"
    class="mt-2 min-h-11 w-full rounded-lg border border-outline bg-surface px-3"
    aria-label={live ? 'Search values' : 'Search widgets'}
    disabled={live?.busy}
    placeholder="Search speed, battery, voltage…"
    bind:value={query}
  />
</label>
{#if live}
  {#if live.error}<p role="alert" class="text-sm text-danger">{live.error}</p>{/if}
  {#if live.busy}<p role="status" class="text-sm text-muted">Saving…</p>{/if}
{:else}
  <p class="mb-4 text-sm text-muted">
    Choose a value for a simple 1 × 1 number. You can change its display and size before adding.
  </p>
  {#if mode.kind === 'custom' && mode.full}<p role="status" class="mb-4 text-warning">
      Dashboard limit reached ({MAX_DASHBOARD_WIDGETS} widgets). Remove a widget first.
    </p>{/if}
{/if}
<div class={live ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4' : undefined}>
  {#if live && query
      .toLocaleLowerCase()
      .trim()
      .split(/\s+/)
      .every((word) => emptyText.includes(word))}
    <button
      type="button"
      class="mb-4 min-h-11 w-full rounded-lg border border-outline bg-surface px-3 text-left font-semibold aria-pressed:border-accent"
      aria-label={empty.name}
      aria-pressed={live.selected === 'empty'}
      {disabled}
      onpointerdown={(e) => activateFromPointer(e, () => live?.onselect('empty', false))}
      onclick={(e) => activateFromKeyboardOrAssistiveClick(e, () => live?.onselect('empty', true))}
      >{empty.name} <span class="text-sm font-normal text-muted">· {empty.label}</span></button
    >
  {:else if !groups.length}<p role="status" class="py-6 text-center text-muted">
      No matching {live ? 'values' : 'widgets'}. Try another value or clear the search.
    </p>{/if}
  {#each groups as group (group.name)}
    <section class="mb-6" aria-label={group.name}>
      <h3 class="mb-2 text-sm font-semibold">{group.name}</h3>
      <div class="grid gap-2 sm:grid-cols-2">
        {#each group.entries as entry (entry.widget.id)}
          {@const field = liveField(entry.widget)}
          {@const selected = live?.selected === field}
          {@const description = !live
            ? entry.description
            : entry.widget.kind === 'action'
              ? dashboardCatalog.actions[entry.widget.action].description
              : ''}
          <button
            type="button"
            class="flex min-h-24 w-full touch-pan-y items-center gap-3 rounded-xl border border-outline bg-surface p-3 text-left disabled:opacity-40"
            {disabled}
            aria-pressed={live ? selected : undefined}
            class:bg-accent-soft={selected}
            class:border-accent={selected}
            aria-label={entry.name}
            aria-describedby={description || selected ? `picker-${entry.widget.id}` : undefined}
            onpointerdown={(e) => activateFromPointer(e, () => choose(entry.widget, false))}
            onclick={(e) => activateFromKeyboardOrAssistiveClick(e, () => choose(entry.widget, true))}
          >
            <span class="min-w-0 flex-1">
              <span class="block font-semibold">{entry.name}</span>
              {#if description || selected}
                <span id={`picker-${entry.widget.id}`} class="mt-1 block text-xs text-muted">
                  {description}
                  {#if selected}<span class="block font-semibold text-accent">✓ Selected</span>{/if}
                </span>
              {/if}
            </span>
            <div
              class="[container-type:inline-size] pointer-events-none flex size-18 shrink-0 flex-col justify-center overflow-hidden rounded-lg bg-canvas p-1 text-center"
              inert
              aria-hidden="true"
            >
              {#if mode.kind === 'custom'}
                <CustomWidget widget={entry.widget} preview {connection} history={mode.history} {units} {nowMs} />
              {:else if field}
                <CompactWidget
                  passive
                  {field}
                  {connection}
                  {units}
                  {nowMs}
                  tuneLabel={mode.tuneLabel}
                  preview={mode.preview}
                  previewInteractions={mode.previewInteractions}
                />
              {/if}
            </div>
          </button>
        {/each}
      </div>
      {#if !live && group.name === 'Values' && !browseAll && !query.trim()}
        <button
          type="button"
          class="mt-2 min-h-11 touch-pan-y rounded-lg px-2 font-semibold text-accent"
          onpointerdown={(e) =>
            activateFromPointer(e, () => {
              browseAll = true;
            })}
          onclick={(e) =>
            activateFromKeyboardOrAssistiveClick(e, () => {
              browseAll = true;
            })}>Browse all values →</button
        >
      {/if}
    </section>
  {/each}
</div>
