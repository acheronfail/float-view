<script lang="ts">
  import { tick } from 'svelte';
  import type { LiveWidgetField, UnitPreferences } from '$lib/backend/contract';
  import { backendState } from '$lib/backend/state.svelte';
  import type { DashboardConnection, PreviewInteractions } from './dashboard-preview';
  import CompactWidget from './CompactWidget.svelte';
  import LiveValuePicker from './LiveValuePicker.svelte';

  let {
    index: slot,
    connection,
    units,
    nowMs,
    tuneLabel,
    onTunes,
    preview,
    previewInteractions,
    onselect,
  }: {
    index: number;
    connection: DashboardConnection;
    units: UnitPreferences;
    nowMs: number;
    tuneLabel?: string;
    onTunes?: () => void;
    preview: boolean;
    previewInteractions?: PreviewInteractions;
    onselect?: (slot: number, field: LiveWidgetField) => Promise<void>;
  } = $props();
  const slots = $derived(connection.liveWidgetSlots);
  const savedField = $derived(slots[slot]);
  let exampleField = $state<LiveWidgetField | null>(null);
  $effect(() => {
    void savedField;
    exampleField = null;
  });
  const field = $derived(preview ? (exampleField ?? slots[slot]) : slots[slot]);
  const alternateDistance = $derived(field === 'distanceM' ? 'odometerM' : field === 'odometerM' ? 'distanceM' : null);
  const connectionKey = $derived(
    JSON.stringify([
      preview,
      preview ? null : backendState.snapshot?.activeConnection?.deviceId,
      connection.savedDeviceId,
      connection.trackingMode,
    ])
  );
  let toggling = $state(false);
  let pickerConnectionKey = $state<string | null>(null);
  $effect(() => {
    if (selectedSlot != null && pickerConnectionKey !== connectionKey) {
      selectedSlot = null;
      error = null;
    }
  });
  let selectedSlot = $state<number | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let trigger: HTMLButtonElement | undefined;
  async function toggleDistance() {
    if (!alternateDistance || toggling || busy) return;
    if (preview) {
      exampleField = alternateDistance;
      return;
    }
    if (backendState.busy) return;
    toggling = true;
    await backendState.updateLiveWidgetSlot(slot, alternateDistance);
    toggling = false;
  }
  function open(button: HTMLButtonElement) {
    pickerConnectionKey = connectionKey;
    trigger = button;
    error = null;
    selectedSlot = slot;
  }
  async function close(keyboard: boolean) {
    if (busy) return;
    selectedSlot = null;
    await tick();
    if (keyboard) trigger?.focus();
    else trigger?.blur();
  }
  async function select(field: LiveWidgetField, keyboard: boolean) {
    if (busy || selectedSlot == null) return;
    if (slots[selectedSlot] === field) {
      exampleField = null;
      await close(keyboard);
      return;
    }
    busy = true;
    error = null;
    const savingKey = pickerConnectionKey;
    let saved = false;
    try {
      if (preview) {
        if (!onselect) throw new Error('This preview is read-only.');
        await onselect(selectedSlot, field);
        saved = true;
      } else saved = await backendState.updateLiveWidgetSlot(selectedSlot, field);
    } catch (e) {
      error = e instanceof Error ? e.message : 'Could not save this reading. Try again.';
    }
    busy = false;
    if (savingKey !== connectionKey || savingKey !== pickerConnectionKey) return;
    if (saved) {
      exampleField = null;
      await close(keyboard);
    } else error ??= backendState.error ?? 'Could not save this reading. Try again.';
  }
</script>

<CompactWidget
  {field}
  {connection}
  {units}
  {nowMs}
  {preview}
  {previewInteractions}
  {tuneLabel}
  {onTunes}
  live={{ slot, connectionKey, open, alternateDistance, toggleDistance, toggling, busy }}
/>
{#if selectedSlot != null}
  <LiveValuePicker
    {tuneLabel}
    {connection}
    {preview}
    {previewInteractions}
    slot={selectedSlot}
    selected={field}
    {units}
    {nowMs}
    {busy}
    {error}
    onselect={select}
    onclose={close}
  />
{/if}
