<script lang="ts">
  import PressButton from '$lib/ui/PressButton.svelte';
  import type { SessionOperationState } from '$lib/backend/contract';
  import { activateFromKeyboardOrAssistiveClick, activateFromPointer } from '$lib/ui/activation';

  let {
    operation,
    oncancel,
    ondecision,
  }: {
    operation: SessionOperationState | null | undefined;
    ondecision: (operationId: string, resume: boolean) => Promise<boolean>;
    oncancel: (operationId: string) => void | Promise<void>;
  } = $props();

  let deciding = $state(false);
  let decisionError = $state<string | null>(null);
  async function decide(resume: boolean) {
    if (deciding || operation?.status !== 'awaitingResume') return;
    const id = operation.operationId;
    deciding = true;
    decisionError = null;
    try {
      if (!(await ondecision(id, resume))) decisionError = id;
    } finally {
      deciding = false;
    }
  }
  const active = $derived(
    operation?.kind === 'prune' && ['queued', 'running', 'reclaiming', 'cancelling'].includes(operation.status)
  );
  function cancel() {
    if (active && operation && operation.status !== 'cancelling') void oncancel(operation.operationId);
  }
</script>

{#if operation?.kind === 'prune' && operation.status === 'awaitingResume'}
  <section aria-label="Interrupted pruning" class="space-y-2 border-b border-outline bg-surface px-4 py-3 text-sm">
    <h2 class="font-medium">Resume pruning sessions?</h2>
    <p>
      Pruning was interrupted. Resume the remaining sessions at {operation.targetResolutionSeconds} seconds or stop here.
      Already pruned sessions stay pruned.
    </p>
    {#if decisionError === operation.operationId}
      <p role="alert" class="text-danger">Could not save your choice. Please try again.</p>
    {/if}
    <div class="flex gap-2">
      <PressButton
        class="touch-manipulation rounded-lg border border-outline px-4 py-2"
        disabled={deciding}
        onactivate={() => decide(false)}>Stop pruning</PressButton
      >
      <PressButton
        class="touch-manipulation rounded-lg bg-accent-soft px-4 py-2 text-on-accent-soft"
        disabled={deciding}
        onactivate={() => decide(true)}>Resume pruning</PressButton
      >
    </div>
  </section>
{:else if active && operation}
  <div class="flex items-center justify-between gap-3 border-b border-outline bg-surface px-4 py-2 text-sm">
    <p role="status">
      {operation.status === 'reclaiming'
        ? 'Reclaiming space…'
        : operation.status === 'cancelling'
          ? 'Cancelling prune…'
          : 'Pruning sessions…'}
    </p>
    <button
      type="button"
      class="touch-manipulation rounded-lg border border-outline px-3 py-2"
      disabled={operation.status === 'cancelling'}
      onpointerdown={(event) => activateFromPointer(event, cancel)}
      onclick={(event) => activateFromKeyboardOrAssistiveClick(event, cancel)}>Cancel</button
    >
  </div>
{/if}
