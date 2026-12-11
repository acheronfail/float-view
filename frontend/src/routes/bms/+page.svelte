<script lang="ts">
  import { getContext, onDestroy, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { connectionReturnHref } from '$lib/app/connection-navigation';
  import { APP_HEADER_CONTEXT, type AppHeaderContext } from '$lib/app/header';
  import { backendState } from '$lib/backend/state.svelte';
  import BmsView from '$lib/features/connection/BmsView.svelte';
  import RefloatConfigurationEditor from '$lib/features/connection/RefloatConfigurationEditor.svelte';
  import { RefloatConfigurationController } from '$lib/features/connection/refloat-configuration.svelte';
  import type { BmsConfigurationIdentity } from '$lib/backend/contract';
  import FullScreenOverlay from '$lib/ui/FullScreenOverlay.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import PressButton from '$lib/ui/PressButton.svelte';
  import { normalizedCustomName } from '$lib/features/boards/autosave';
  import { activateFromKeyboardOrAssistiveClick, activateFromPointer } from '$lib/ui/activation';
  import { backDismissal } from '$lib/ui/back-dismissal';

  const appHeader = getContext<AppHeaderContext>(APP_HEADER_CONTEXT);
  const headerOwner = '/bms';
  const connection = $derived(backendState.snapshot?.activeConnection);
  const configurationSummary = $derived(
    connection?.deviceKind === 'bms' && connection.state === 'ready' ? connection.bmsConfiguration : null
  );
  const savedBms = $derived(
    backendState.savedDevices.find((device) => device.savedDeviceId === connection?.savedDeviceId)
  );
  let disconnecting = $state(false);
  let renaming = $state(false);
  let saving = $state(false);
  let name = $state('');
  let renameError = $state<string | null>(null);
  let configurationButton: HTMLButtonElement | undefined = $state();
  let configuration = $state<{
    generation: number;
    controller: RefloatConfigurationController<BmsConfigurationIdentity>;
    trigger?: HTMLButtonElement;
  } | null>(null);

  function openConfiguration(trigger?: HTMLButtonElement) {
    if (!configurationSummary || backendState.busy || configuration) return;
    const generation = configurationSummary.connectionGeneration;
    configuration = {
      generation,
      trigger,
      controller: new RefloatConfigurationController<BmsConfigurationIdentity>(
        {
          openRefloatConfiguration: () => backendState.openBmsConfiguration(),
          refloatConfigurationSchema: (cursor) => backendState.bmsConfigurationSchema(generation, cursor),
          readRefloatConfiguration: (source, refresh) => backendState.readBmsConfiguration(generation, source, refresh),
          writeRefloatConfiguration: (identity, revision, values) =>
            backendState.writeBmsConfiguration(identity, revision, values),
        },
        '',
        'bms'
      ),
    };
  }

  function closeConfiguration() {
    const trigger = configuration?.trigger;
    configuration = null;
    void tick().then(() => {
      if (trigger?.isConnected && !trigger.disabled) trigger.focus();
      else appHeader.focusMenu();
    });
  }

  $effect(() => {
    const summary = connection?.bmsConfiguration;
    if (configuration && summary?.connectionGeneration === configuration.generation) {
      configuration.controller.reconcile(summary);
    } else if (configuration) {
      closeConfiguration();
    }
  });

  $effect(() => {
    if (!connection) return;
    appHeader.set(headerOwner, {
      title: connection.displayName,
      subtitle: connection.state === 'ready' ? 'Battery management system' : connection.state.replaceAll('_', ' '),
      subtitleClass: connection.state === 'ready' ? 'text-sm text-success' : 'text-sm capitalize text-warning',
      menuLabel: 'BMS actions',
      menu: [
        ...(configurationSummary
          ? [
              {
                label: 'Configuration',
                icon: 'sliders-horizontal' as const,
                disabled: backendState.busy,
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  openConfiguration();
                },
              },
            ]
          : []),
        ...(savedBms && connection.state === 'ready'
          ? [
              {
                label: 'Rename BMS',
                icon: 'pencil' as const,
                disabled: backendState.busy,
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  name = savedBms.customDisplayName ?? savedBms.displayName;
                  renameError = null;
                  renaming = true;
                },
              },
            ]
          : []),
        {
          label: 'Back to app',
          icon: 'arrow-left',
          onactivate: (closeMenu: () => void) => {
            closeMenu();
            void goto(connectionReturnHref);
          },
        },
        {
          label: 'Disconnect',
          appearance: 'destructive',
          disabled: backendState.busy || disconnecting,
          onactivate: (closeMenu: () => void) => {
            closeMenu();
            void disconnect();
          },
        },
      ],
    });
  });
  onDestroy(() => appHeader.clear(headerOwner));

  function mountRename(node: HTMLDialogElement) {
    node.showModal();
    void tick().then(() => {
      const input = node.querySelector('input');
      input?.focus();
      input?.select();
    });
    return { destroy: () => node.close() };
  }

  function closeRename() {
    if (saving) return;
    renaming = false;
    void tick().then(() => appHeader.focusMenu());
  }

  async function saveName() {
    if (saving || !savedBms) return;
    const next = normalizedCustomName(name);
    if (next && new TextEncoder().encode(next).length > 128) {
      renameError = 'Choose a shorter name.';
      return;
    }
    if (
      next === (savedBms.customDisplayName ?? null) ||
      (!savedBms.customDisplayName && next === savedBms.displayName)
    ) {
      closeRename();
      return;
    }
    saving = true;
    renameError = null;
    const saved = await backendState.updateSavedDeviceName(savedBms.savedDeviceId, next);
    saving = false;
    if (saved) closeRename();
    else renameError = backendState.error ?? 'The name could not be saved. Try again.';
  }

  async function disconnect() {
    if (disconnecting) return;
    disconnecting = true;
    await backendState.disconnectDevice();
    disconnecting = false;
    if (!backendState.snapshot?.activeConnection) await goto('#/', { replaceState: true });
  }
</script>

<section aria-labelledby="app-title" class="flex flex-1 flex-col gap-4 px-4 py-3 sm:px-6">
  {#if connection?.deviceKind === 'bms'}
    <BmsView bms={connection.bms} units={backendState.settings?.unitPreferences.temperature ?? 'metric'}>
      {#snippet footer()}
        {#if configurationSummary}
          <PressButton
            bind:button={configurationButton}
            aria-haspopup="dialog"
            class="flex min-h-11 w-full touch-manipulation items-center gap-3 rounded-lg border border-outline bg-elevated p-3 text-left font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
            disabled={backendState.busy}
            onactivate={() => openConfiguration(configurationButton)}
          >
            <Icon name="sliders-horizontal" class="size-4 shrink-0 text-muted" />
            <span class="flex-1">Configure BMS</span>
            <Icon name="chevron-right" class="size-4 shrink-0 text-muted" />
          </PressButton>
        {/if}
      {/snippet}
    </BmsView>
  {:else}
    <p class="text-muted">Identifying battery management system…</p>
  {/if}
  {#if backendState.error && !renaming}<p role="alert" class="text-warning">{backendState.error}</p>{/if}
</section>

{#if configuration}
  <FullScreenOverlay
    title="Configure BMS"
    titleId="bms-configuration-title"
    closeLabel="Done"
    fixedContent
    headerShadow
    onclose={closeConfiguration}
  >
    <RefloatConfigurationEditor controller={configuration.controller} titleId="bms-configuration-title" />
  </FullScreenOverlay>
{/if}

{#if renaming && savedBms}
  <dialog
    use:mountRename
    use:backDismissal={{ close: closeRename }}
    oncancel={(event) => {
      event.preventDefault();
      closeRename();
    }}
    aria-labelledby="rename-bms-title"
    aria-describedby="rename-bms-help"
    class="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-outline bg-surface p-5 text-foreground shadow-2xl backdrop:bg-black/60"
  >
    <h2 id="rename-bms-title" class="text-xl font-semibold">Rename BMS</h2>
    <form
      class="mt-4 flex flex-col gap-2"
      onsubmit={(event) => {
        event.preventDefault();
        void saveName();
      }}
    >
      <label for="bms-name" class="text-sm font-medium">Display name</label>
      <input
        id="bms-name"
        type="text"
        bind:value={name}
        placeholder={savedBms.advertisedName ?? 'Bluetooth name'}
        disabled={saving}
        class="w-full rounded-lg border border-outline bg-elevated px-3 py-2 focus-visible:outline-2 focus-visible:outline-accent"
      />
      <p id="rename-bms-help" class="text-sm text-muted">Leave blank to use the Bluetooth name.</p>
      {#if renameError}<p role="alert" class="text-sm text-warning">{renameError}</p>{/if}
      <div class="mt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          class="touch-manipulation rounded-lg border border-outline px-4 py-2"
          disabled={saving}
          onpointerdown={(event) => activateFromPointer(event, closeRename)}
          onclick={(event) => activateFromKeyboardOrAssistiveClick(event, closeRename)}>Cancel</button
        >
        <button
          type="submit"
          class="touch-manipulation rounded-lg bg-accent-fill px-4 py-2 font-medium text-on-accent disabled:opacity-50"
          disabled={saving}
          onpointerdown={(event) => activateFromPointer(event, saveName)}
          onclick={(event) => {
            event.preventDefault();
            activateFromKeyboardOrAssistiveClick(event, saveName);
          }}>{saving ? 'Saving…' : 'Save name'}</button
        >
      </div>
    </form>
  </dialog>
{/if}
