<script lang="ts">
  import type { SessionSummary } from '$lib/backend/contract';
  import { backendState } from '$lib/backend/state.svelte';
  import { formatDistanceM } from '$lib/features/measurements/format';
  import ListItem from '$lib/ui/ListItem.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import { latestRideBoard } from './last-ride';
  import { sessionStartDateLabel } from './session-label';

  const latestBoardId = $derived(latestRideBoard(backendState.savedDevices)?.savedDeviceId);
  const nextBoardId = $derived(latestRideBoard(backendState.savedDevices, latestBoardId)?.savedDeviceId);
  const activeRideId = $derived(
    backendState.snapshot?.activeConnection?.activeSession?.sessionId ?? backendState.snapshot?.pausedRide?.sessionId
  );
  // Snapshot objects are replaced even when the session catalog is unchanged.
  const catalogRevision = $derived(backendState.sessionCatalogRevision);
  const units = $derived(backendState.settings?.unitPreferences.distance ?? 'metric');
  let loaded = $state<{ savedDeviceId: string; session: SessionSummary } | null>(null);
  const session = $derived(loaded?.session.sessionId === activeRideId ? null : loaded?.session);
  const board = $derived(backendState.savedDevices.find((device) => device.savedDeviceId === loaded?.savedDeviceId));
  let error = $state<string | null>(null);
  let retry = $state(0);

  $effect(() => {
    const id = latestBoardId;
    const otherId = nextBoardId;
    const activeId = activeRideId;
    const revision = catalogRevision;
    void retry;
    error = null;
    if (!id) {
      loaded = null;
      return;
    }
    let cancelled = false;

    async function loadLatest(savedDeviceId: string) {
      const isFinished = (session: SessionSummary) => session.state !== 'active' && session.sessionId !== activeId;
      // The catalog allows one active ride, so two entries are enough on its board.
      const page = await backendState.listSessions(savedDeviceId, 2);
      if (cancelled || page.catalogRevision !== revision) return;
      const session = page.items.find(isFinished);
      if (otherId && (!session || session !== page.items[0])) {
        // When the newest entry is skipped, compare with the newest ride on any other board.
        const otherPage = await backendState.listSessions(otherId, 1);
        if (cancelled || otherPage.catalogRevision !== revision) return;
        const otherSession = otherPage.items.find(isFinished);
        if (otherSession && (!session || Date.parse(otherSession.startedAt) > Date.parse(session.startedAt))) {
          loaded = { savedDeviceId: otherId, session: otherSession };
          return;
        }
      }
      loaded = session ? { savedDeviceId, session } : null;
    }

    void loadLatest(id).catch((cause) => {
      if (!cancelled) error = cause instanceof Error ? cause.message : String(cause);
    });
    return () => {
      cancelled = true;
    };
  });
</script>

{#if session && board}
  <ListItem
    outlined
    href={`#/sessions/${encodeURIComponent(session.sessionId)}?board=${encodeURIComponent(board.savedDeviceId)}`}
    title="Most recent ride"
    subtitle={`${board.displayName} · ${sessionStartDateLabel(session.startedAt) ?? 'Unknown date'} · ${Math.round(session.totalElapsedMs / 60000)} min · ${formatDistanceM(session.distanceM, units).replace(' ', '\u00a0')}`}
  >
    {#snippet trailing()}
      <Icon name="chevron-right" class="size-5 shrink-0 text-muted" />
    {/snippet}
  </ListItem>
{/if}
{#if error}
  <div>
    <p role="alert" class="text-warning">Unable to load most recent ride: {error}</p>
    <ListItem
      title="Try again"
      subtitle="Load most recent ride"
      onactivate={() => {
        retry += 1;
      }}
    />
  </div>
{/if}
