<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, children }: { label: string; children: Snippet } = $props();
</script>

<div class="@container">
  <div class="grid items-center gap-2 @[18rem]:grid-cols-[minmax(0,1fr)_11rem]">
    <p class="min-w-0 text-sm font-medium text-balance wrap-anywhere">{label}</p>
    {@render children()}
  </div>
</div>
