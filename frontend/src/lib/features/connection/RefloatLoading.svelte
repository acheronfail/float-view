<script lang="ts">
  import { backendState } from '$lib/backend/state.svelte';

  const progress = $derived(backendState.snapshot?.activeConnection?.refloatConfiguration?.schemaDownload);
</script>

<div class="grid gap-2 py-2 text-sm text-muted">
  {#if progress}
    <div class="flex items-center justify-between gap-3">
      <span>Downloading Refloat settings…</span>
      <span class="tabular-nums">{Math.floor((progress.received / progress.total) * 100)}%</span>
    </div>
    <progress
      aria-label="Downloading Refloat settings"
      class="h-2 w-full overflow-hidden rounded-full"
      value={progress.received}
      max={progress.total}
    ></progress>
  {:else}
    <p role="status" class="flex items-center gap-2">
      <span
        aria-hidden="true"
        class="size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin"
      ></span>
      Loading Refloat settings…
    </p>
  {/if}
</div>

<style>
  progress {
    appearance: none;
    background: var(--color-elevated);
  }
  progress::-webkit-progress-bar {
    background: var(--color-elevated);
  }
  progress::-webkit-progress-value {
    background: var(--color-accent-fill);
  }
  progress::-moz-progress-bar {
    background: var(--color-accent-fill);
  }
</style>
