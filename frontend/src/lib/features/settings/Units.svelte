<script lang="ts">
  import { measurementKinds, type UnitPreference, type UnitPreferences } from '$lib/backend/contract';
  import { backendState } from '$lib/backend/state.svelte';
  import SettingRow from '$lib/ui/SettingRow.svelte';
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
  <section aria-label="Measurement units" class="space-y-4">
    {#each measurementKinds as kind (kind)}
      {@const measurement = measurements[kind]}
      <SettingRow label={measurement.label}>
        <SegmentedControl
          label={measurement.label}
          options={[
            { value: 'metric', label: measurement.metric, ariaLabel: `Metric · ${measurement.metric}` },
            { value: 'imperial', label: measurement.imperial, ariaLabel: `Imperial · ${measurement.imperial}` },
          ]}
          value={preferences[kind]}
          disabled={pending}
          onchange={(value) => select(kind, value)}
        />
      </SettingRow>
    {/each}
  </section>
{/if}
