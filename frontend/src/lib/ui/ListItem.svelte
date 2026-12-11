<script lang="ts">
  import { navigationLink } from './navigation-link';
  import type { Snippet } from 'svelte';
  import type { Activation } from './activation';
  import PressButton from './PressButton.svelte';

  type ListItemProps = {
    title: string;
    subtitle: string;
    href?: string;
    trailing?: Snippet;
    leading?: Snippet;
    onactivate?: Activation;
    disabled?: boolean;
    emphasized?: boolean;
    outlined?: boolean;
  };

  let {
    title,
    subtitle,
    href,
    trailing,
    leading,
    onactivate,
    disabled = false,
    emphasized = false,
    outlined = false,
  }: ListItemProps = $props();
  const interactiveClass = $derived(
    'flex w-full min-w-0 touch-manipulation items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors motion-feedback motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ' +
      (emphasized
        ? ' border-accent bg-accent-soft hover:bg-accent-soft/80 disabled:hover:bg-accent-soft'
        : ' bg-elevated hover:border-outline hover:bg-surface disabled:hover:bg-elevated ' +
          (outlined ? 'border-outline' : 'border-transparent disabled:hover:border-transparent'))
  );
</script>

{#if href}
  <a class={interactiveClass} {href} use:navigationLink>
    {#if leading}{@render leading()}{/if}
    <span class="block min-w-0 flex-1">
      <span class="block font-medium">{title}</span>
      <span class="text-sm text-muted">{subtitle}</span>
    </span>
    {#if trailing}{@render trailing()}{/if}
  </a>
{:else if onactivate}
  <PressButton class={interactiveClass} {disabled} {onactivate}>
    {#if leading}{@render leading()}{/if}
    <span class="block min-w-0 flex-1">
      <span class="block font-medium">{title}</span>
      <span class="text-sm text-muted">{subtitle}</span>
    </span>
    {#if trailing}{@render trailing()}{/if}
  </PressButton>
{:else}
  <div class="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-elevated p-3">
    {#if leading}{@render leading()}{/if}
    <div class="min-w-0 flex-1">
      <span class="block font-medium">{title}</span>
      <span class="text-sm text-muted">{subtitle}</span>
    </div>
    {#if trailing}{@render trailing()}{/if}
  </div>
{/if}
