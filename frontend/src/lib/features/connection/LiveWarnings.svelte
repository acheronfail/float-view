<script lang="ts">
  import { backendState } from '$lib/backend/state.svelte';
  import { refloatMenuActions } from './live';
  import { firmwareFaultWarning } from './live-status';
  import { activateFromPointer, activateFromKeyboardOrAssistiveClick } from '$lib/ui/activation';
  import LiveWarningBanner from './LiveWarningBanner.svelte';
  import { warningLayer } from './warning-layer';
  import type { ActiveConnection } from '$lib/backend/contract';
  let {
    connection,
    onfaulthistory,
    onenablerefloat,
    onconfigure,
  }: {
    connection: ActiveConnection;
    onfaulthistory: () => void;
    onenablerefloat: () => void;
    onconfigure?: (trigger: HTMLButtonElement) => void;
  } = $props();
  const batteryMismatch = $derived(
    !!connection.savedDeviceId &&
      connection.deviceKind === 'board' &&
      connection.batteryEstimate.unavailableReason === 'series_mismatch'
  );
  const sample = $derived(connection.latestSample);
  const faultWarning = $derived(firmwareFaultWarning(sample));
  const hasReservedWarnings = $derived(batteryMismatch || sample?.imuTimeoutActive);
  const refloatDisabled = $derived(connection.refloatControls?.packageEnabled === false);
  const enableRefloat = $derived(
    refloatMenuActions(connection).find(
      (action) => action.kind === 'control' && action.control === 'package' && action.enabled
    )
  );
  function enable() {
    if (enableRefloat && !enableRefloat.disabled && !backendState.busy) onenablerefloat();
  }
</script>

{#if hasReservedWarnings || faultWarning || refloatDisabled}
  <div
    use:warningLayer
    class="live-warning-layer inset-x-0 top-0 z-30 mx-2 shrink-0 {hasReservedWarnings ? 'relative' : 'absolute'}"
    aria-label="Board warnings"
  >
    <div class="flex flex-col gap-2">
      {#if sample?.imuTimeoutActive}
        <LiveWarningBanner
          role="alert"
          title="IMU timeout"
          description="The board stopped receiving IMU data. Step off the board."
        />
      {/if}
      {#if batteryMismatch}
        <LiveWarningBanner
          role="status"
          tone="warning"
          title="Battery setup mismatch"
          description="The selected battery’s series cell count does not match the controller. Battery percentage is unavailable."
        >
          {#snippet footer()}
            {#if onconfigure}
              <button
                type="button"
                class="mt-2 min-h-11 touch-manipulation rounded-lg border border-warning px-3 py-2 text-sm font-semibold"
                onpointerdown={(event) => {
                  const trigger = event.currentTarget;
                  activateFromPointer(event, () => onconfigure?.(trigger));
                }}
                onclick={(event) => {
                  const trigger = event.currentTarget;
                  activateFromKeyboardOrAssistiveClick(event, () => onconfigure?.(trigger));
                }}>Review battery settings</button
              >
            {/if}
          {/snippet}
        </LiveWarningBanner>
      {/if}
    </div>
    {#if faultWarning || refloatDisabled}
      <div class="absolute inset-x-0 top-full flex flex-col gap-2" class:mt-2={hasReservedWarnings}>
        {#if faultWarning}
          <LiveWarningBanner
            role="alert"
            title={faultWarning.title}
            description={`${sample?.firmwareFault ? 'Controller fault active' : 'Fatal error latched'} · View details`}
            warningIcon
            action={{ label: `Open faults and errors: ${faultWarning.title}`, activate: onfaulthistory }}
          />
        {/if}
        {#if refloatDisabled}
          <LiveWarningBanner role="status" title="Refloat is disabled" warningIcon>
            {#snippet accessory()}
              <button
                type="button"
                class="min-h-11 shrink-0 touch-manipulation rounded-lg border border-danger bg-danger/10 px-3 py-2 text-sm font-semibold disabled:opacity-50"
                disabled={!enableRefloat || enableRefloat.disabled || backendState.busy}
                aria-label="Enable Refloat"
                aria-busy={enableRefloat?.pending || undefined}
                onpointerdown={(event) => activateFromPointer(event, enable)}
                onclick={(event) => activateFromKeyboardOrAssistiveClick(event, enable)}
                >{enableRefloat?.pending ? 'Enabling…' : 'Enable'}</button
              >
            {/snippet}
          </LiveWarningBanner>
        {/if}
      </div>
    {/if}
  </div>
{/if}
