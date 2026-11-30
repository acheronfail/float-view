<script lang="ts">
  import { tick } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import type { BatteryPreset } from '$lib/backend/contract';
  import Icon from '$lib/ui/Icon.svelte';
  import { activateFromKeyboardOrAssistiveClick, activateFromPointer } from '$lib/ui/activation';
  import { backDismissal } from '$lib/ui/back-dismissal';

  let { presets, selected, onselect }: { presets: BatteryPreset[]; selected: string; onselect: (id: string) => void } =
    $props();

  const panelId = $props.id();
  const customLabel = 'Custom / not listed';
  let expanded = $state(false);
  let query = $state('');
  let trigger: HTMLButtonElement;
  let search = $state<HTMLInputElement>();
  let results = $state<HTMLDivElement>();

  const selectedLabel = $derived(
    presets.find((preset) => preset.id === selected)?.label ??
      (selected === 'custom' ? customLabel : 'Choose your battery')
  );
  const terms = $derived(
    query
      .toLowerCase()
      .replace(/\b(\d+)\s*s\s*(\d+)\s*p\b/g, '$1s$2p')
      .split(/\s+/)
      .filter(Boolean)
  );
  const groups = $derived.by(() => {
    const matches = new SvelteMap<string, BatteryPreset[]>();
    for (const preset of presets) {
      const { manufacturer, label, cellLabel, seriesCount, parallelCount } = preset;
      const text = `${manufacturer} ${label} ${cellLabel} ${seriesCount}s${parallelCount}p`.toLowerCase();
      if (!terms.every((term) => text.includes(term))) continue;
      const group = matches.get(manufacturer) ?? [];
      group.push(preset);
      matches.set(manufacturer, group);
    }
    return matches;
  });

  function close() {
    expanded = false;
    query = '';
    trigger.focus({ preventScroll: true });
  }

  async function toggle(focusSearch: boolean) {
    if (expanded) {
      close();
      return;
    }
    expanded = true;
    if (focusSearch) {
      await tick();
      search?.focus();
    }
  }

  function choose(id: string) {
    close();
    if (id !== selected || id === 'custom') onselect(id);
  }
</script>

<div class="text-sm sm:col-span-2">
  <span class="mb-1 block text-muted">Battery</span>
  <button
    type="button"
    class="flex min-h-11 w-full touch-manipulation items-center justify-between gap-3 rounded-md border border-outline bg-elevated px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
    aria-label={`Battery: ${selectedLabel}`}
    aria-expanded={expanded}
    aria-controls={expanded ? panelId : undefined}
    bind:this={trigger}
    onpointerdown={(event) => activateFromPointer(event, () => toggle(false))}
    onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => toggle(true))}
  >
    <span>{selectedLabel}</span>
    <span
      aria-hidden="true"
      class="mr-1 size-2 shrink-0 border-r-2 border-b-2 border-muted"
      class:rotate-45={!expanded}
      class:-rotate-135={expanded}
    ></span>
  </button>

  {#if expanded}
    <div id={panelId} class="mt-2 rounded-xl border border-outline bg-surface" use:backDismissal={{ close }}>
      <div class="border-b border-outline p-2">
        <label class="relative block">
          <span class="sr-only">Search battery presets</span>
          <span
            class="i-lucide-search pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            aria-hidden="true"
          ></span>
          <input
            type="search"
            maxlength="128"
            placeholder="Search brand, pack, or cell"
            class="min-h-11 w-full rounded-lg border border-outline bg-canvas py-2 pr-3 pl-9 text-base focus-visible:outline-2 focus-visible:outline-accent"
            bind:this={search}
            bind:value={query}
            oninput={() => {
              results?.scrollTo(0, 0);
            }}
          />
        </label>
      </div>
      <div class="max-h-[min(20rem,38dvh)] overflow-y-auto overscroll-contain" bind:this={results}>
        {#if !groups.size}
          <p role="status" class="px-5 py-5 text-muted">No matching batteries.</p>
        {/if}
        {#each groups as [manufacturer, group] (manufacturer)}
          <div role="group" aria-label={manufacturer} class="pb-1">
            <!-- Overlap the scroll clip so fractional pixel rounding cannot expose a strip of the row behind it. -->
            <p
              aria-hidden="true"
              class="sticky -top-px z-10 bg-surface px-4 pt-2 pb-1 text-xs font-semibold text-muted"
            >
              {manufacturer}
            </p>
            {#each group as preset (preset.id)}
              {@const labelId = `${panelId}-${preset.id}`}
              <button
                type="button"
                aria-labelledby={labelId}
                aria-describedby={`${labelId}-details`}
                aria-pressed={preset.id === selected}
                class="flex min-h-12 w-full touch-pan-y items-center justify-between gap-3 px-4 py-2 text-left hover:bg-elevated focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-pressed:bg-accent-soft"
                onpointerdown={(event) => activateFromPointer(event, () => choose(preset.id))}
                onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => choose(preset.id))}
              >
                <span class="min-w-0">
                  <span id={labelId} class="block font-medium">{preset.label}</span>
                  <span id={`${labelId}-details`} class="mt-0.5 block text-xs text-muted">
                    {preset.seriesCount}S{preset.parallelCount}P{#if preset.nominalCapacityAh != null}{` · ${preset.nominalCapacityAh} Ah nominal`}{/if}
                  </span>
                </span>
                {#if preset.id === selected}<Icon name="check" class="shrink-0 text-accent" />{/if}
              </button>
            {/each}
          </div>
        {/each}
      </div>
      <div class="border-t border-outline p-2">
        <button
          type="button"
          class="flex min-h-11 w-full touch-manipulation items-center justify-between gap-2 rounded-md px-2 text-left font-medium hover:bg-elevated focus-visible:outline-2 focus-visible:outline-accent"
          onpointerdown={(event) => activateFromPointer(event, () => choose('custom'))}
          onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => choose('custom'))}
        >
          {customLabel}
          <Icon name="chevron-right" class="shrink-0 text-muted" />
        </button>
      </div>
    </div>
  {/if}
</div>
