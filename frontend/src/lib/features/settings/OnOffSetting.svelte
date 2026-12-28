<script lang="ts">
  import SegmentedControl from '$lib/ui/SegmentedControl.svelte';
  import SettingRow from '$lib/ui/SettingRow.svelte';

  let { label, checked, onchange }: { label: string; checked: boolean; onchange: (value: boolean) => unknown } =
    $props();
</script>

<SettingRow {label}>
  <SegmentedControl
    {label}
    options={[
      { value: false, label: 'Off' },
      { value: true, label: 'On' },
    ]}
    value={checked}
    {onchange}
  />
</SettingRow>
