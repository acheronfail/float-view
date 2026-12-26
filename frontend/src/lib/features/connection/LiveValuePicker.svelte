<script lang="ts">
  import { backDismissal } from '$lib/ui/back-dismissal';
  import { createMotion } from '$lib/ui/motion';
  import { onMount } from 'svelte';
  import WidgetPicker from './WidgetPicker.svelte';
  import type { LiveWidgetField, UnitPreferences } from '$lib/backend/contract';
  import type { DashboardConnection, PreviewInteractions } from './dashboard-preview';
  import { activateFromPointer, activateFromKeyboardOrAssistiveClick } from '$lib/ui/activation';

  const motion = createMotion();
  let {
    connection,
    preview,
    previewInteractions,
    slot,
    selected,
    tuneLabel,
    units,
    nowMs,
    busy,
    error,
    onselect,
    onclose,
  }: {
    connection: DashboardConnection;
    preview: boolean;
    previewInteractions?: PreviewInteractions;
    slot: number;
    selected: LiveWidgetField;
    tuneLabel?: string;
    units: UnitPreferences;
    nowMs: number;
    busy: boolean;
    error: string | null;
    onselect: (field: LiveWidgetField, keyboard: boolean) => void;
    onclose: (keyboard: boolean) => void;
  } = $props();
  let dialog: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
  });
</script>

<dialog
  use:backDismissal={{
    close: () => {
      if (!busy) onclose(true);
    },
  }}
  use:motion.surface={'panel'}
  bind:this={dialog}
  aria-labelledby="live-value-picker-title"
  aria-describedby="live-value-picker-description"
  aria-busy={busy}
  class="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-canvas p-0 text-foreground backdrop:bg-canvas"
  oncancel={(event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!busy) onclose(true);
  }}
>
  <div class="app-safe-area app-safe-area-without-tabs flex h-full min-h-0 flex-col">
    <header class="flex shrink-0 items-center justify-between gap-3 border-b border-outline pb-3">
      <div>
        <h2 id="live-value-picker-title" class="text-xl font-bold">Choose a value</h2>
        <p id="live-value-picker-description" class="mt-1 text-sm text-muted">
          Box {slot + 1} · Tap a reading or control to use it.
          {#if preview}<span class="block">Preview · Example values</span>{/if}
        </p>
      </div>
      <button
        type="button"
        class="min-h-11 touch-manipulation rounded-lg border border-outline px-4"
        disabled={busy}
        onpointerdown={(event) => activateFromPointer(event, () => onclose(false))}
        onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => onclose(true))}>Cancel</button
      >
    </header>
    <WidgetPicker
      {connection}
      {units}
      {nowMs}
      mode={{ kind: 'live', selected, tuneLabel, busy, error, preview, previewInteractions, onselect }}
    />
  </div>
</dialog>
