<script lang="ts">
  import { getContext, onMount, onDestroy, tick } from 'svelte';
  import { UI_RESTORATION, type UiRestoration, uiHref } from '$lib/app/ui-restoration.svelte';
  import { goto } from '$app/navigation';
  import { APP_HEADER_CONTEXT, type AppHeaderContext } from '$lib/app/header';
  import { backendState } from '$lib/backend/state.svelte';
  import { formatDistanceM } from '$lib/features/measurements/format';
  import type { SessionExportFormat } from '$lib/backend/session-export-client';
  import SessionList from '$lib/features/sessions/SessionList.svelte';
  import FullScreenOverlay from '$lib/ui/FullScreenOverlay.svelte';
  import ConfirmDialog from '$lib/ui/ConfirmDialog.svelte';
  import BoardEditor from './BoardEditor.svelte';

  let { savedDeviceId }: { savedDeviceId: string } = $props();
  const restoration = getContext<UiRestoration>(UI_RESTORATION);
  let actionError = $state<string | null>(null);
  let presentationReady = $state(false);
  let configureOpen = $state(false);
  let forgetPrompt = $state<{ savedDeviceId: string; pausedSessionId: string | null } | null>(null);
  let forgetting = $state(false);
  let editor = $state<BoardEditor>();
  const appHeader = getContext<AppHeaderContext>(APP_HEADER_CONTEXT);
  const headerOwner = '/sessions/boards/[savedDeviceId]';
  onMount(() => {
    const checkpoint = restoration.take('boardHistory');
    configureOpen =
      checkpoint?.surface?.kind === 'boardConfiguration' && checkpoint.surface.savedDeviceId === savedDeviceId;
    presentationReady = true;
  });
  $effect(() => {
    if (!presentationReady) return;
    restoration.present(
      uiHref({ kind: 'boardHistory', savedDeviceId }),
      null,
      configureOpen ? { kind: 'boardConfiguration', savedDeviceId, batteryOnly: false } : null
    );
  });

  const board = $derived(backendState.savedDevices.find((value) => value.savedDeviceId === savedDeviceId));
  const active = $derived(backendState.snapshot?.activeConnection?.savedDeviceId === savedDeviceId);
  const pausedRide = $derived(backendState.snapshot?.pausedRide);
  const pausedSessionId = $derived(pausedRide?.savedDeviceId === savedDeviceId ? pausedRide.sessionId : null);
  const promptCurrent = $derived(
    !active && forgetPrompt?.savedDeviceId === savedDeviceId && forgetPrompt.pausedSessionId === pausedSessionId
  );
  const units = $derived(backendState.settings?.unitPreferences.distance ?? 'metric');
  const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

  function duration(milliseconds: number): string {
    const minutes = Math.round(milliseconds / 60_000);
    if (minutes < 60) return `${minutes} min`;
    return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  }

  function formatDate(value: string | null): string {
    if (!value) return 'No rides yet';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Unknown' : dateFormatter.format(date);
  }

  $effect(() => {
    if (!board) {
      appHeader.set(headerOwner, { title: 'Board', backHref: '#/sessions', backLabel: 'Sessions' });
      return;
    }
    appHeader.set(headerOwner, {
      title: board.displayName,
      backHref: '#/sessions',
      backLabel: 'Sessions',
      menuLabel: 'Board actions',
      menu: [
        {
          label: 'Configure board',
          appearance: board.profileComplete ? ('normal' as const) : ('warning' as const),
          disabled: backendState.busy,
          onactivate: (closeMenu: () => void) => openConfigure(closeMenu),
        },
        {
          label: 'Customise views',
          onactivate: (closeMenu: () => void) => {
            closeMenu();
            void goto(`#/sessions/boards/${encodeURIComponent(savedDeviceId)}/views`);
          },
        },
        {
          label: 'Export all · Float View archives',
          disabled: backendState.busy || board.summary.sessionCount === 0,
          onactivate: (closeMenu: () => void) => exportAll(closeMenu, 'float-view-archive'),
        },
        {
          label: 'Export all · CSV ZIPs',
          disabled: backendState.busy || board.summary.sessionCount === 0,
          onactivate: (closeMenu: () => void) => exportAll(closeMenu, 'csv'),
        },
        {
          label: 'Forget board',
          appearance: 'destructive' as const,
          disabled: active || backendState.busy,
          onactivate: (closeMenu: () => void) => requestForget(closeMenu),
        },
      ],
    });
  });

  onDestroy(() => appHeader.clear(headerOwner));

  $effect(() => {
    if (backendState.status === 'connected' && !board) {
      void goto('#/sessions', { replaceState: true });
    }
  });

  async function exportAll(closeMenu: () => void, format: SessionExportFormat) {
    if (backendState.busy || !board || board.summary.sessionCount === 0) return;
    closeMenu();
    await backendState.exportBoardSessions(savedDeviceId, format);
  }

  function openConfigure(closeMenu: () => void) {
    closeMenu();
    configureOpen = true;
  }

  function requestForget(closeMenu: () => void) {
    closeMenu();
    actionError = null;
    if (!active) forgetPrompt = { savedDeviceId, pausedSessionId };
  }

  $effect(() => {
    if (forgetPrompt && !forgetting && !promptCurrent) void closeForget();
  });

  async function closeConfigure() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    await tick();
    if ((await editor?.flush()) === false) return;
    configureOpen = false;
    await tick();
    appHeader.focusMenu();
  }

  async function confirmForgetStep() {
    if (forgetting || !forgetPrompt || !promptCurrent) return;
    forgetting = true;
    actionError = null;
    if (forgetPrompt.pausedSessionId) {
      const ended = await backendState.endRide(forgetPrompt.pausedSessionId);
      forgetting = false;
      if (ended) await closeForget();
      else actionError = backendState.error ?? 'The ride could not be ended. Please try again.';
      return;
    }
    const deleted = await backendState.deleteSavedDevice(savedDeviceId);
    forgetting = false;
    if (!deleted) {
      actionError = backendState.error ?? 'The board could not be forgotten. Please try again.';
      return;
    }
    forgetPrompt = null;
    await goto('#/sessions', { replaceState: true });
  }

  async function closeForget() {
    forgetPrompt = null;
    await tick();
    appHeader.focusMenu();
  }
</script>

{#if board}
  <section aria-labelledby="app-title" class="space-y-5 py-2">
    <section aria-label="Board summary" class="grid grid-cols-2 gap-3">
      <div class="rounded-lg border border-outline bg-elevated p-3">
        <p class="text-sm text-muted">Sessions</p>
        <p class="text-xl">{board.summary.sessionCount}</p>
      </div>
      <div class="rounded-lg border border-outline bg-elevated p-3">
        <p class="text-sm text-muted">Riding time</p>
        <p class="text-xl">{duration(board.summary.totalRidingElapsedMs)}</p>
      </div>
      <div class="rounded-lg border border-outline bg-elevated p-3">
        <p class="text-sm text-muted">Distance</p>
        <p class="text-xl">{formatDistanceM(board.summary.totalDistanceM, units)}</p>
      </div>
      <div class="rounded-lg border border-outline bg-elevated p-3">
        <p class="text-sm text-muted">Most recent</p>
        <p class="text-xl">{formatDate(board.summary.mostRecentSessionAt)}</p>
      </div>
    </section>

    {#if backendState.error}
      <p role="alert" class="text-warning">{backendState.error}</p>
    {/if}
    {#if backendState.exportStatus}
      <p role="status" class="text-muted">{backendState.exportStatus}</p>
    {/if}
    <p class="text-sm text-muted">Export all saves one ZIP. Active recordings are skipped.</p>

    <section aria-label="Board sessions" class="space-y-3">
      <h2 class="text-xl font-semibold">Sessions</h2>
      <SessionList {savedDeviceId} />
    </section>
  </section>
{:else if backendState.status === 'connected'}
  <section class="rounded-2xl border border-outline bg-surface p-5">
    <p role="alert" class="text-warning">This saved board is no longer available.</p>
  </section>
{:else}
  <p class="text-muted">Loading saved board…</p>
{/if}

<ConfirmDialog
  open={forgetPrompt !== null}
  titleId="forget-board-confirmation-title"
  title={forgetPrompt?.pausedSessionId ? 'End paused ride?' : 'Forget board?'}
  description={forgetPrompt?.pausedSessionId
    ? 'End this board’s paused ride before forgetting it. You won’t be able to resume the ride. To remove the board afterwards, choose Forget board again.'
    : 'This will also remove all saved sessions from this board. This cannot be undone.'}
  confirmLabel={forgetPrompt?.pausedSessionId ? 'End ride' : 'Forget board'}
  appearance="destructive"
  busy={forgetting}
  error={actionError}
  onconfirm={confirmForgetStep}
  oncancel={closeForget}
/>

{#if configureOpen && board}
  <FullScreenOverlay title="Board configuration" titleId="board-history-configure-title" onclose={closeConfigure}>
    <BoardEditor bind:this={editor} {savedDeviceId} embedded onclose={closeConfigure} />
  </FullScreenOverlay>
{/if}
