<script lang="ts">
  import { type RecordedTune, MAX_RECORDED_TUNES } from '$lib/backend/contract';
  import PressButton from '$lib/ui/PressButton.svelte';
  import { formatChartElapsedTime } from './chart-tooltip';
  import { tuneDifferences } from './tune-history';

  let {
    tunes,
    selected,
    error,
    loading,
    onselect,
    onretry,
  }: {
    tunes: RecordedTune[];
    selected: number | null;
    error: boolean;
    loading: boolean;
    onselect: (tune: RecordedTune | null) => void;
    onretry: () => void;
  } = $props();

  const entries = $derived(tunes.map((tune, i) => ({ tune, rows: tuneDifferences(tune, tunes[i - 1]) })));
</script>

<section aria-label="Tune history" class="my-4 rounded-lg border border-outline bg-elevated p-3">
  <h2 class="flex items-center gap-2 font-semibold">
    <span class="text-violet-500" aria-hidden="true">◆</span>Tune history
  </h2>
  {#if error}
    <p role="alert" class="text-sm text-warning">Could not load tune history.</p>
    <PressButton class="min-h-11 touch-manipulation text-sm" onactivate={onretry}>Retry</PressButton>
  {:else if loading}
    <p role="status" class="text-sm text-muted">Loading tunes…</p>
  {:else if !entries.length}
    <p class="text-sm text-muted">Not recorded</p>
  {:else}
    <ol class="mt-1 divide-y divide-outline">
      {#each entries as { tune, rows }, i (tune.sequence)}
        {@const open = selected === tune.sequence}
        <li>
          <PressButton
            id={'session-tune-' + tune.sequence}
            aria-expanded={open}
            style="scroll-margin-top: calc(var(--section-header-top) + 0.75rem)"
            class="flex min-h-11 w-full touch-manipulation items-center gap-3 text-left text-sm"
            onactivate={() => onselect(open ? null : tune)}
          >
            <time class="font-mono text-xs text-muted">{formatChartElapsedTime(tune.elapsedMs, 0)}</time>
            <span class="flex-1 font-medium"
              >{i === 0
                ? 'First recorded tune'
                : rows.length === 1
                  ? '1 setting changed'
                  : rows.length + ' settings changed'}</span
            >
            <span aria-hidden="true">{open ? '−' : '+'}</span>
          </PressButton>
          {#if open}
            <table class="mb-3 w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
              <thead class="text-xs text-muted"
                ><tr
                  ><th class="w-1/2">Setting</th>{#if i}<th>Before</th>{/if}<th>{i ? 'After' : 'Value'}</th></tr
                ></thead
              >
              <tbody class="divide-y divide-outline">
                {#each rows as row (row.name)}
                  <tr
                    ><th scope="row" class="py-2 pr-2 font-normal"
                      >{row.label}
                      {#if row.label !== row.name}<span class="block text-xs text-muted">{row.name}</span>{/if}
                    </th>
                    {#if i}<td class="pr-1 text-muted">{row.before}</td>{/if}
                    <td class="font-medium">{row.after}</td></tr
                  >
                {/each}
              </tbody>
            </table>
          {/if}
        </li>
      {/each}
    </ol>
    {#if tunes.length >= MAX_RECORDED_TUNES}<p class="text-xs text-muted">
        Recording limit reached. Later changes may be missing.
      </p>{/if}
  {/if}
</section>
