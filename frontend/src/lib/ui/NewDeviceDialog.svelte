<script lang="ts">
  import { backDismissal } from '$lib/ui/back-dismissal';
  import { createMotion } from './motion';
  import Icon from './Icon.svelte';
  import { tick } from 'svelte';
  import { activateFromKeyboardOrAssistiveClick, activateFromPointer, type Activation } from './activation';

  const { appear: appearSurface, exit: exitSurface, surface: enterSurface } = createMotion();

  let {
    open,
    deviceName,
    busy = false,
    error = null,
    oncancel,
    onguest,
    onsave,
  }: {
    open: boolean;
    deviceName: string;
    busy?: boolean;
    error?: string | null;
    oncancel: Activation;
    onguest: Activation;
    onsave: Activation;
  } = $props();

  const id = $props.id();
  let dialog = $state<HTMLElement>();
  let cancelButton = $state<HTMLButtonElement>();

  $effect(() => {
    if (!open || typeof document === 'undefined') return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    void tick().then(() => cancelButton?.focus());
    return () => previouslyFocused?.focus();
  });

  function cancel() {
    if (!busy) void oncancel();
  }

  function guest() {
    if (!busy) void onguest();
  }

  function save() {
    if (!busy) void onsave();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!open) return;

    if (event.key !== 'Tab' || !dialog) return;
    const controls = Array.from(
      dialog.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled)')
    );
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div in:appearSurface={'content'} out:exitSurface class="fixed inset-0 z-50 grid place-items-center p-4">
    <button
      type="button"
      class="press-feedback-none absolute inset-0 h-full w-full cursor-default touch-none bg-black/60"
      aria-label="Dismiss connection prompt"
      tabindex="-1"
      onpointerdown={(event) => activateFromPointer(event, cancel)}
      onclick={(event) => activateFromKeyboardOrAssistiveClick(event, cancel)}
    ></button>
    <div
      use:enterSurface={'dialog'}
      bind:this={dialog}
      use:backDismissal={{ close: cancel }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      class="relative grid max-h-[calc(100dvh-2rem)] w-full max-w-sm gap-3 overflow-y-auto rounded-2xl border border-outline bg-surface p-5 shadow-2xl"
    >
      <div class="flex items-start justify-between gap-2">
        <h2 id={`${id}-title`} class="min-w-0 self-center text-xl leading-tight font-semibold wrap-anywhere">
          Connect to {deviceName}?
        </h2>
        <button
          bind:this={cancelButton}
          type="button"
          aria-label="Cancel"
          class="grid size-11 shrink-0 touch-manipulation place-items-center rounded-full bg-elevated text-muted disabled:opacity-50"
          disabled={busy}
          onpointerdown={(event) => activateFromPointer(event, cancel)}
          onclick={(event) => activateFromKeyboardOrAssistiveClick(event, cancel)}
          ><Icon name="x" class="text-xl" /></button
        >
      </div>
      {#if error}<p role="alert" class="text-sm wrap-anywhere text-warning">{error}</p>{/if}
      <div class="grid gap-2">
        <button
          type="button"
          aria-labelledby={`${id}-save`}
          aria-describedby={`${id}-save-detail`}
          class="grid touch-manipulation grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-3 rounded-xl border border-transparent bg-accent-fill px-3 py-3 text-left text-on-accent disabled:opacity-50"
          disabled={busy}
          onpointerdown={(event) => activateFromPointer(event, save)}
          onclick={(event) => activateFromKeyboardOrAssistiveClick(event, save)}
        >
          <Icon name="bookmark" class="mt-0.5 text-xl" />
          <span>
            <span id={`${id}-save`} class="block font-semibold">Save and connect</span>
            <span id={`${id}-save-detail`} class="mt-0.5 block text-sm">
              Remember it for next time. Saved boards also record rides.
            </span>
          </span>
        </button>
        <button
          type="button"
          aria-labelledby={`${id}-once`}
          aria-describedby={`${id}-once-detail`}
          class="grid touch-manipulation grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-3 rounded-xl border border-outline px-3 py-3 text-left disabled:opacity-50"
          disabled={busy}
          onpointerdown={(event) => activateFromPointer(event, guest)}
          onclick={(event) => activateFromKeyboardOrAssistiveClick(event, guest)}
        >
          <Icon name="bluetooth" class="mt-0.5 text-xl" />
          <span>
            <span id={`${id}-once`} class="block font-semibold">Connect once</span>
            <span id={`${id}-once-detail`} class="mt-0.5 block text-sm text-muted">
              Live view only. Nothing is saved.
            </span>
          </span>
        </button>
      </div>
      {#if busy}<p class="text-sm text-muted" role="status">Connecting…</p>{/if}
    </div>
  </div>
{/if}
