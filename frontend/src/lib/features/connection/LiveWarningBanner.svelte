<script lang="ts">
  import type { Snippet } from 'svelte';
  import { activateFromKeyboardOrAssistiveClick, activateFromPointer } from '$lib/ui/activation';
  import Icon from '$lib/ui/Icon.svelte';

  let {
    title,
    description,
    tone = 'danger',
    role,
    warningIcon = false,
    action,
    accessory,
    footer,
  }: {
    title: string;
    description?: string;
    tone?: 'danger' | 'warning';
    role: 'alert' | 'status';
    warningIcon?: boolean;
    action?: { label: string; activate: () => void };
    accessory?: Snippet;
    footer?: Snippet;
  } = $props();

  const frame = $derived(
    `flex w-full items-center gap-2 rounded-xl border bg-surface px-3 py-2 text-left shadow-lg ${
      tone === 'danger' ? 'border-danger text-danger' : 'border-warning text-warning'
    }`
  );
</script>

{#snippet message(announcement?: 'alert' | 'status')}
  <div class="flex min-w-0 flex-1 items-center gap-2" role={announcement}>
    {#if warningIcon}<Icon name="triangle-alert" class="shrink-0 text-xl" />{/if}
    <div class="min-w-0 flex-1">
      <span class="block text-sm font-semibold">{title}</span>
      {#if description}<span class="block text-xs">{description}</span>{/if}
    </div>
  </div>
{/snippet}

{#if action}
  <div {role}>
    <button
      type="button"
      class="{frame} touch-manipulation"
      aria-label={action.label}
      onpointerdown={(event) => activateFromPointer(event, action.activate)}
      onclick={(event) => activateFromKeyboardOrAssistiveClick(event, action.activate)}
    >
      {@render message()}
      <Icon name="chevron-right" class="shrink-0" />
    </button>
  </div>
{:else}
  <div class={frame}>
    <div class="min-w-0 flex-1">
      {@render message(role)}
      {@render footer?.()}
    </div>
    {@render accessory?.()}
  </div>
{/if}
