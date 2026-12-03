<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { activateFromKeyboardOrAssistiveClick, activateFromPointer } from './activation';

  let {
    button = $bindable(),
    onactivate,
    preventPointerDownDefault = false,
    children,
    ...attributes
  }: Omit<HTMLButtonAttributes, 'type' | 'onpointerdown' | 'onclick'> & {
    button?: HTMLButtonElement;
    onactivate: (source: 'pointer' | 'keyboard') => void | Promise<void>;
    preventPointerDownDefault?: boolean;
  } = $props();
</script>

<button
  {...attributes}
  bind:this={button}
  type="button"
  onpointerdown={(event) => activateFromPointer(event, () => onactivate('pointer'), { preventPointerDownDefault })}
  onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => onactivate('keyboard'))}
>
  {@render children?.()}
</button>
