<script lang="ts">
  import type { AlertLog } from './alert-log.svelte';
  import FullScreenOverlay from '$lib/ui/FullScreenOverlay.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import { alertIcons, groupAlerts } from './alert-log';
  import PressButton from '$lib/ui/PressButton.svelte';

  let { log, onclose }: { log: AlertLog; onclose: () => void } = $props();
  const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });
  const entries = $derived(log.entries);
  let expanded = $state<number | null>(null);
  const groups = $derived(groupAlerts(entries ?? []));
</script>

<FullScreenOverlay title="Alert log" titleId="announcement-history-title" {onclose}>
  <div class="mx-auto max-w-2xl">
    {#if log.failed}
      <div role="alert" class="flex items-center justify-between gap-3 py-3 text-sm">
        Couldn’t load the latest alerts.
        <PressButton class="min-h-11 touch-manipulation rounded-lg border border-outline px-4" onactivate={log.retry}
          >Retry</PressButton
        >
      </div>
    {/if}
    {#if entries?.length}
      <p class="mb-3 text-sm text-muted">
        {entries.length === 100 ? 'Latest 100 alerts' : entries.length === 1 ? '1 alert' : `${entries.length} alerts`} this
        ride · Includes muted alerts
      </p>
      <ol aria-label="Ride alerts" class="divide-y divide-outline">
        {#each groups as { key, latest, earlier } (key)}
          {@const warning = latest.kind === 'temperature' || latest.kind === 'battery'}
          {@const heading =
            latest.kind === 'temperature'
              ? 'High temperature'
              : latest.kind === 'speed'
                ? 'Speed ' + latest.parts[0]
                : latest.parts[0]}
          {@const detail = latest.parts.slice(latest.kind === 'temperature' ? 0 : 1).join(' · ')}
          {@const open = expanded === key}
          <li>
            {#snippet row()}
              <span
                class={[
                  'flex size-9 shrink-0 items-center justify-center rounded-full',
                  warning ? 'bg-warning/10 text-warning' : 'bg-accent-soft text-on-accent-soft',
                ]}
              >
                <Icon name={alertIcons[latest.kind]} class="text-lg" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-center gap-1.5">
                  <span class="text-sm font-semibold" class:text-warning={warning}>{heading}</span>
                  {#if earlier.length}
                    <span
                      class="inline-flex items-center gap-0.5 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-on-accent-soft"
                    >
                      ×{earlier.length + 1}<Icon name="chevron-down" class={open ? 'rotate-180' : ''} />
                    </span>
                  {/if}
                </span>
                {#if detail}<span class="mt-0.5 block text-xs leading-5 text-muted">{detail}</span>{/if}
              </span>
              <time class="shrink-0 text-xs text-muted tabular-nums" datetime={latest.firedAt}
                >{time.format(new Date(latest.firedAt))}</time
              >
            {/snippet}
            {#if earlier.length}
              <PressButton
                class="flex min-h-11 w-full touch-pan-y items-center gap-3 py-3 text-left"
                aria-expanded={open}
                onactivate={() => {
                  expanded = open ? null : key;
                }}
              >
                {@render row()}
              </PressButton>
              {#if open}
                <div class="mb-3 ml-12 flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted">
                  <span>Earlier alerts</span>
                  <div class="flex flex-wrap justify-end gap-x-3 gap-y-1 tabular-nums">
                    {#each earlier as alert (alert.id)}
                      <time datetime={alert.firedAt}>{time.format(new Date(alert.firedAt))}</time>
                    {/each}
                  </div>
                </div>
              {/if}
            {:else}
              <div class="flex items-center gap-3 py-3">{@render row()}</div>
            {/if}
          </li>
        {/each}
      </ol>
    {:else if !log.failed}
      {#if entries === null}
        <p role="status">Loading alerts…</p>
      {:else}
        <div class="mx-auto max-w-xs space-y-2 py-12 text-center">
          <Icon name="bell" class="text-3xl text-muted" />
          <p class="font-semibold">No alerts yet</p>
          <p class="text-sm text-muted">
            This log keeps the last 100 alerts from this ride, even when speech and notifications are off.
          </p>
        </div>
      {/if}
    {/if}
  </div>
</FullScreenOverlay>
