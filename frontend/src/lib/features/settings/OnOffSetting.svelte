<script lang="ts">
  import SegmentedControl from '$lib/ui/SegmentedControl.svelte';
  let {
    label,
    checked,
    onchange,
    inline = false,
  }: { inline?: boolean; label: string; checked: boolean; onchange: (value: boolean) => unknown } = $props();
</script>

<div class={inline ? 'grid items-center gap-2 min-[360px]:grid-cols-[minmax(0,1fr)_11rem]' : 'space-y-2'}>
  <p class="text-sm font-medium">{label}</p>
  <SegmentedControl
    {label}
    options={[
      { value: false, label: 'Off' },
      { value: true, label: 'On' },
    ]}
    value={checked}
    {onchange}
  />
</div>
