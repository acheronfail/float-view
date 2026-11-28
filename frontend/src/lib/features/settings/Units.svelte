<script lang="ts">
  import { measurementKinds, type UnitPreference, type UnitPreferences } from '$lib/backend/contract';
  import { backendState } from '$lib/backend/state.svelte';
  import SegmentedControl from '$lib/ui/SegmentedControl.svelte';

  const measurements = {
    speed: { label: 'Speed', metric: 'km/h', imperial: 'mph' },
    distance: { label: 'Distance', metric: 'km', imperial: 'mi' },
    elevation: { label: 'Elevation', metric: 'm', imperial: 'ft' },
    temperature: { label: 'Temperature', metric: '°C', imperial: '°F' },
  };

  let pending = $state(false);
  const preferences = $derived(backendState.settings?.unitPreferences);

  async function select(kind: keyof UnitPreferences, value: UnitPreference) {
    if (!preferences || pending) return;
    pending = true;
    try {
      await backendState.updateSessionSettings({ unitPreferences: { ...preferences, [kind]: value } });
    } finally {
      pending = false;
    }
  }
</script>

{#if preferences}
  <section aria-label="Measurement units" class="space-y-5 sm:grid sm:grid-cols-2 sm:space-y-0 sm:gap-x-6 sm:gap-y-5">
    {#each measurementKinds as kind (kind)}
      {@const measurement = measurements[kind]}
      <div class="space-y-2">
        <p class="text-sm font-medium">{measurement.label}</p>
        <SegmentedControl
          label={measurement.label}
          options={[
            { value: 'metric', label: `Metric · ${measurement.metric}` },
            { value: 'imperial', label: `Imperial · ${measurement.imperial}` },
          ]}
          value={preferences[kind]}
          disabled={pending}
          onchange={(value) => select(kind, value)}
        />
      </div>
    {/each}
  </section>
{/if}
