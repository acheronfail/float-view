<script lang="ts">
  import PausedRide from '$lib/features/sessions/PausedRide.svelte';
  import { createMotion } from '$lib/ui/motion';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import AppHeaderSubtitle from '$lib/app/AppHeaderSubtitle.svelte';
  import { backendState } from '$lib/backend/state.svelte';
  import type { DiscoveredDevice } from '$lib/backend/contract';
  import Icon from '$lib/ui/Icon.svelte';
  import type { IconName } from '$lib/ui/icon';
  import ListItem from '$lib/ui/ListItem.svelte';
  import BoardIcon from '$lib/features/boards/BoardIcon.svelte';
  import NewDeviceDialog from '$lib/ui/NewDeviceDialog.svelte';
  import SectionTitle from '../../ui/SectionTitle.svelte';
  import Spinner from '../../ui/Spinner.svelte';
  import { discoveryNotice, discoveryLocationPermission } from './discovery-status';
  import { activateFromPointer, activateFromKeyboardOrAssistiveClick } from '$lib/ui/activation';

  const { discover: discoverRow } = createMotion();

  const locationPermission = $derived(discoveryLocationPermission(backendState.snapshot?.permissions));
  const bluetoothPermission = $derived(
    backendState.snapshot?.permissions.find((row) => row.permission === 'bluetooth')
  );
  const recoveryPermission = $derived(
    locationPermission && (backendState.snapshot?.bluetooth.scanPermission !== 'not_determined' || !bluetoothPermission)
      ? locationPermission
      : bluetoothPermission
  );
  const permissionPending = $derived(backendState.scanPermissionPending || recoveryPermission?.pending === true);
  const notice = $derived(discoveryNotice(backendState.snapshot?.bluetooth, permissionPending, locationPermission));

  const discoveredDevices = $derived(
    [...backendState.discoveredDevices].sort((a, b) => Number(!!b.savedDeviceId) - Number(!!a.savedDeviceId))
  );

  const SCAN_INTERVAL_MS = 10_000;
  const RETRY_INTERVAL_MS = 1_000;
  let connectionError = $state<string | null>(null);
  let pendingDevice = $state<DiscoveredDevice | null>(null);

  onMount(() => {
    let active = true;
    let requestedLocation = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const wait = (delayMs: number) =>
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, delayMs);
      });

    async function scanWhileActive() {
      while (active) {
        if (
          backendState.status === 'connected' &&
          recoveryPermission === locationPermission &&
          locationPermission?.status === 'notDetermined' &&
          locationPermission.action === 'requestPermission' &&
          !requestedLocation &&
          !permissionPending &&
          !backendState.permissionBusy &&
          !backendState.busy
        ) {
          requestedLocation = true;
          await backendState.recoverPermission(locationPermission);
          if (!active) return;
        }
        const needsPermission = backendState.snapshot?.bluetooth.scanPermission === 'not_determined';
        if (
          backendState.status === 'connected' &&
          (!notice || needsPermission) &&
          !backendState.scanError &&
          !permissionPending &&
          !backendState.permissionBusy &&
          !backendState.scanning &&
          !backendState.busy
        ) {
          await backendState.scan();
          if (!active) return;
          await wait(needsPermission ? RETRY_INTERVAL_MS : SCAN_INTERVAL_MS);
        } else {
          await wait(RETRY_INTERVAL_MS);
        }
      }
    }

    void scanWhileActive();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  });

  async function chooseDevice(device: DiscoveredDevice) {
    if (backendState.busy) return;
    if (!device.savedDeviceId) {
      connectionError = null;
      pendingDevice = device;
      return;
    }
    if (await backendState.connectDevice(device.deviceId, 'saved')) await goto('#/live');
  }

  function cancelNewDevice() {
    pendingDevice = null;
  }

  async function connectNewDevice(trackingMode: 'saved' | 'guest') {
    const device = pendingDevice;
    if (!device) return;
    connectionError = null;
    if (await backendState.connectDevice(device.deviceId, trackingMode)) {
      pendingDevice = null;
      await goto('#/live');
    } else {
      connectionError = backendState.error ?? 'The device could not be connected. Please try again.';
    }
  }

  function signalBarCount(rssi: number | null | undefined) {
    if (rssi === null || rssi === undefined || !Number.isFinite(rssi)) return 0;
    if (rssi >= -60) return 4;
    if (rssi >= -70) return 3;
    if (rssi >= -80) return 2;
    return 1;
  }

  function signalIconName(rssi: number | null | undefined): IconName {
    switch (signalBarCount(rssi)) {
      case 1:
        return 'signal-low';
      case 2:
        return 'signal-medium';
      case 3:
      case 4:
        return 'signal-high';
      default:
        return 'signal';
    }
  }

  function formatSignalStrength(rssi: number | null | undefined) {
    return rssi === null || rssi === undefined || !Number.isFinite(rssi) ? 'Unavailable' : `${rssi} dBm`;
  }
</script>

<AppHeaderSubtitle owner="/">
  <span aria-live="polite" class="inline-flex items-center gap-2">
    {#if backendState.status !== 'connected'}
      {backendState.status === 'failed' ? 'Connection unavailable' : 'Connecting…'}
    {:else if notice}
      {notice.title}
    {:else if backendState.scanError}
      Scan unavailable
    {:else if backendState.scanning}
      <Spinner /> Scanning…
    {:else}
      Ready to scan
    {/if}
  </span>
</AppHeaderSubtitle>

<section aria-label="VESC devices" class="flex flex-col gap-4 py-2">
  {#if backendState.snapshot?.pausedRide}<PausedRide ride={backendState.snapshot.pausedRide} />{/if}
  {#if backendState.status === 'connected'}
    {#if notice}
      <div role="status" class="rounded-lg border border-outline bg-elevated p-4">
        <div class="flex items-center gap-3">
          <Icon
            name={recoveryPermission === locationPermission && locationPermission ? 'map-pin-off' : 'bluetooth-off'}
            class="text-3xl text-warning"
          />
          <h2 class="text-lg font-medium">{notice.title}</h2>
        </div>
        <p class="mt-3 text-muted">{notice.detail}</p>
        {#if recoveryPermission?.action && !permissionPending}
          <button
            type="button"
            class="mt-3 touch-manipulation rounded-lg bg-accent-fill px-4 py-2 text-on-accent disabled:opacity-50"
            disabled={backendState.busy || backendState.permissionBusy}
            onpointerdown={(event) =>
              activateFromPointer(event, () => backendState.recoverPermission(recoveryPermission!))}
            onclick={(event) =>
              activateFromKeyboardOrAssistiveClick(event, () => backendState.recoverPermission(recoveryPermission!))}
            >{recoveryPermission.action === 'requestPermission'
              ? recoveryPermission.permission === 'location'
                ? 'Allow location'
                : 'Allow Bluetooth'
              : 'Open settings'}</button
          >
        {/if}
        {#if backendState.permissionError}<p role="alert" class="mt-3 text-warning">
            {backendState.permissionError}
          </p>{/if}
        {#if backendState.scanError}<p role="alert" class="mt-3 text-warning">{backendState.scanError}</p>{/if}
        <p class="mt-3 text-sm text-muted">You can still browse your saved boards and sessions.</p>
      </div>
    {:else if backendState.scanError}
      <div role="alert" class="rounded-lg border border-outline bg-elevated p-4">
        <h2 class="text-lg font-medium">Could not scan for boards</h2>
        <p class="mt-3 text-warning">{backendState.scanError}</p>
        <button
          type="button"
          class="mt-3 touch-manipulation rounded-lg bg-accent-fill px-4 py-2 text-on-accent disabled:opacity-50"
          disabled={backendState.busy}
          onpointerdown={(event) => activateFromPointer(event, () => backendState.scan())}
          onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => backendState.scan())}
          >Try scanning again</button
        >
      </div>
    {:else if backendState.discoveredDevices.length}
      <div class="flex flex-col gap-2">
        <SectionTitle title="Discovered devices" />
        <ul class="flex flex-col gap-2">
          {#each discoveredDevices as device (device.deviceId)}
            {@const saved = backendState.savedDevices.find((entry) => entry.savedDeviceId === device.savedDeviceId)}
            <li in:discoverRow>
              <ListItem
                title={saved?.displayName || device.name || device.deviceId}
                subtitle={device.deviceId}
                onactivate={() => chooseDevice(device)}
                disabled={backendState.busy}
                emphasized={!!device.savedDeviceId}
              >
                {#snippet leading()}
                  {#if saved?.deviceKind === 'bms'}
                    <span class="grid w-20 shrink-0 place-items-center text-accent">
                      <Icon name="battery" class="text-4xl" />
                    </span>
                  {:else if device.savedDeviceId}
                    <BoardIcon
                      appearance={saved?.appearance}
                      class="w-20 shrink-0 [--board-background:var(--color-accent-soft)]"
                    />
                  {/if}
                {/snippet}
                {#snippet trailing()}
                  <span class="flex shrink-0 flex-col items-end gap-1">
                    {#if device.savedDeviceId}
                      <span class="text-xs font-medium text-on-accent-soft">
                        {saved?.deviceKind === 'bms' ? 'Saved BMS' : 'Saved board'}
                      </span>
                    {/if}
                    <span
                      aria-label={`Signal strength: ${formatSignalStrength(device.rssi)}`}
                      class="inline-flex shrink-0 items-center gap-1 text-accent"
                      role="img"
                    >
                      <Icon name={signalIconName(device.rssi)} class="text-3xl" />
                      <span class="text-xs whitespace-nowrap text-muted tabular-nums">
                        {formatSignalStrength(device.rssi)}
                      </span>
                    </span>
                  </span>
                {/snippet}
              </ListItem>
            </li>
          {/each}
        </ul>
      </div>
    {:else}
      <p class="text-center text-muted">
        {backendState.scanning ? 'Looking for VESC devices…' : 'Keep your board nearby and powered on.'}
      </p>
    {/if}
  {:else if backendState.status === 'failed'}
    <p role="alert" class="text-warning">{backendState.error}</p>
    <button
      type="button"
      class="touch-manipulation rounded-lg bg-elevated px-4 py-2"
      onpointerdown={(event) => activateFromPointer(event, () => backendState.connect())}
      onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => backendState.connect())}>Retry</button
    >
  {:else}
    <p class="text-muted">Connecting to backend…</p>
  {/if}

  {#if backendState.error && backendState.status !== 'failed'}
    <p role="alert" class="text-warning">{backendState.error}</p>
  {/if}
</section>

<NewDeviceDialog
  open={pendingDevice !== null}
  error={connectionError}
  deviceName={pendingDevice?.name || pendingDevice?.deviceId || 'this device'}
  busy={backendState.busy}
  oncancel={cancelNewDevice}
  onguest={() => connectNewDevice('guest')}
  onsave={() => connectNewDevice('saved')}
/>
