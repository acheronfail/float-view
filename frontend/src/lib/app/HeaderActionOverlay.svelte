<script lang="ts">
  import { backDismissal } from '$lib/ui/back-dismissal';
  import { createMotion } from '$lib/ui/motion';
  import { onMount } from 'svelte';
  import type { AppHeaderAction, AppHeaderPatch } from './header';
  import Icon from '$lib/ui/Icon.svelte';
  import PressButton from '$lib/ui/PressButton.svelte';
  import ToggleIndicator from '$lib/ui/ToggleIndicator.svelte';
  import { wrappedDialogFocus } from '$lib/ui/dialog';

  const motion = createMotion();

  let {
    label,
    subtitle,
    status,
    statusClass = 'text-muted',
    actions,
    unavailable = false,
    warning,
    notice,
    button = $bindable(),
    open = $bindable(false),
  }: {
    label: string;
    subtitle: string;
    status?: string;
    statusClass?: string;
    actions: AppHeaderAction[];
    unavailable?: boolean;
    warning?: string;
    notice?: AppHeaderPatch['menuNotice'];
    button?: HTMLButtonElement;
    open?: boolean;
  } = $props();

  const titleId = $props.id();
  const noticeId = `${titleId}-notice`;
  let dialog: HTMLDialogElement;
  let doneButton = $state<HTMLButtonElement>();
  let scrollArea: HTMLDivElement;
  let activationFrame: number | undefined;
  const sessionGroups = $derived(
    ['Chart display', 'Session']
      .map((heading) => ({ heading, items: actions.filter((action) => action.group === heading) }))
      .filter(({ items }) => items.length)
  );
  const dashboard = $derived(actions.filter((action) => action.group === 'Dashboard'));
  const views = $derived(dashboard.filter((action) => action.selected !== undefined));
  const shortcuts = $derived(dashboard.filter((action) => action.selected === undefined));
  const history = $derived(actions.filter((action) => action.group === 'Ride history'));
  const quickControls = $derived(
    ['Lighting', 'Refloat controls', 'Refloat settings']
      .map((group) => actions.filter((action) => action.group === group))
      .filter((items) => items.length > 0)
  );
  const board = $derived(actions.filter((action) => action.group === 'Board'));
  const advanced = $derived(actions.filter((action) => action.group === 'Advanced'));
  const connection = $derived(actions.filter((action) => action.group === 'Connection'));
  const backAction = $derived(actions.find((action) => action.group === 'App'));

  onMount(() => () => {
    if (activationFrame !== undefined) cancelAnimationFrame(activationFrame);
    dialog.close();
  });

  $effect(() => {
    if (open && !dialog.open && !unavailable) openDialog();
    if (!open && dialog.open) dialog.close();
    if (unavailable && open) close(false);
  });

  function show() {
    if (unavailable) return;
    openDialog();
    open = true;
  }

  function openDialog() {
    dialog.showModal();
    scrollArea.scrollTop = 0;
    doneButton?.focus({ preventScroll: true });
  }

  function close(keyboard: boolean) {
    if (activationFrame !== undefined) cancelAnimationFrame(activationFrame);
    activationFrame = undefined;
    dialog.close();
    open = false;
    if (keyboard) button?.focus();
    else button?.blur();
  }

  function activate(action: AppHeaderAction, keyboard: boolean) {
    if (action.disabled || action.pending || action.checked === null || unavailable || activationFrame !== undefined)
      return;
    if (keyboard) {
      void action.onactivate(() => close(true));
      return;
    }
    // Scrollable tiles retain the touch gesture's default mouse events. Let
    // those finish before handing focus to another dialog or route.
    activationFrame = requestAnimationFrame(() => {
      activationFrame = undefined;
      if (!open || action.disabled || action.pending || action.checked === null || unavailable) return;
      void action.onactivate(() => close(false));
    });
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const controls = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const active = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    const target = wrappedDialogFocus(active, controls, event.shiftKey);
    if (!target) return;
    event.preventDefault();
    target.focus();
  }
</script>

<PressButton
  bind:button
  class={`grid h-11 w-11 shrink-0 touch-manipulation place-items-center rounded-full border disabled:opacity-50 ${notice || warning ? 'border-warning/40 bg-warning/10 text-warning' : 'border-outline bg-surface'}`}
  title={notice?.title ?? warning}
  aria-label={label}
  aria-describedby={notice ? noticeId : undefined}
  aria-haspopup="dialog"
  aria-expanded={open}
  disabled={unavailable}
  preventPointerDownDefault
  onactivate={show}
>
  <Icon name="ellipsis-vertical" class="text-xl" />
</PressButton>
{#if notice}
  <span id={noticeId} class="sr-only">{notice.title}</span>
{/if}

<dialog
  use:backDismissal={{ close: () => close(true), enabled: open }}
  use:motion.surface={'panel'}
  bind:this={dialog}
  aria-labelledby={titleId}
  onkeydown={handleKeydown}
  class="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-canvas p-0 text-foreground backdrop:bg-canvas"
  oncancel={(event) => {
    event.preventDefault();
    event.stopPropagation();
    close(true);
  }}
>
  <div
    class:session-overlay={!!sessionGroups.length}
    class="app-safe-area app-safe-area-without-tabs mx-auto flex h-full min-h-0 max-w-4xl flex-col"
  >
    <header
      class="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-outline pb-3 sm:pb-5"
    >
      <div class={['min-w-0 flex-1', backAction && 'max-[360px]:basis-full']}>
        <h2 id={titleId} class="text-xl font-bold tracking-tight wrap-anywhere sm:text-2xl">{label}</h2>
        <div class="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs sm:text-sm">
          <span class="min-w-0 truncate font-semibold" title={subtitle}>{subtitle}</span>
          {#if status}
            <span class={`inline-flex min-w-0 items-baseline gap-1.5 ${statusClass}`}>
              <span aria-hidden="true" class="size-1.5 shrink-0 self-center rounded-full bg-current"></span>
              <span class="truncate">{status}</span>
            </span>
          {/if}
        </div>
      </div>
      <div class="flex shrink-0 gap-2">
        {#if backAction}
          {@const action = backAction}
          <PressButton
            class="inline-flex min-h-11 touch-manipulation items-center gap-1 rounded-lg border border-accent/40 bg-accent-soft px-2.5 text-sm font-semibold text-on-accent-soft sm:px-4"
            onactivate={(source) => activate(action, source === 'keyboard')}
          >
            <Icon name="arrow-left" class="shrink-0 text-base" />
            {action.label}
          </PressButton>
        {/if}
        <PressButton
          bind:button={doneButton}
          class="min-h-11 touch-manipulation rounded-lg border border-outline bg-surface px-3 text-sm font-semibold sm:px-4"
          onactivate={(source) => close(source === 'keyboard')}>Done</PressButton
        >
      </div>
    </header>

    <div
      data-action-scroll
      bind:this={scrollArea}
      class="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain py-3 sm:py-5"
    >
      {#if notice}
        <div class="mb-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm" role="status">
          <p class="font-semibold">{notice.title}</p>
          <p>{notice.detail}</p>
        </div>
      {/if}
      {#if warning}
        <p class="mb-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm" role="status">
          {warning}
        </p>
      {/if}

      {#if sessionGroups.length}
        <div class="grid content-start gap-5 sm:grid-cols-2 sm:gap-x-6">
          {#each sessionGroups as { heading, items } (heading)}
            <section aria-label={heading} class="min-w-0">
              <h3 class="sticky -top-3 z-10 bg-canvas py-2 text-sm font-semibold text-muted sm:-top-5">{heading}</h3>
              <div class="card divide-y divide-outline">
                {#each items as action, index (action.label)}
                  {#if action.unavailableReason && action.unavailableReason !== items[index - 1]?.unavailableReason}
                    <p id={titleId + '-reason'} class="bg-elevated px-3 py-2 text-sm wrap-anywhere text-muted">
                      {action.unavailableReason}
                    </p>
                  {/if}
                  {@render control(action, false)}
                {/each}
              </div>
            </section>
          {/each}
        </div>
      {:else}
        {@render boardActions()}
      {/if}
    </div>
  </div>
</dialog>

{#snippet boardActions()}
  <div class="grid content-start gap-3 sm:grid-cols-2 sm:grid-rows-[auto_auto_auto_1fr] sm:gap-x-6 sm:gap-y-5">
    <section aria-label="Dashboard" class="card compact-actions sm:col-start-1 sm:row-start-1">
      {#if views.length}
        <div
          role="group"
          aria-label="Dashboard view"
          class="m-2 grid auto-cols-fr grid-flow-col gap-1 rounded-lg border border-outline bg-canvas p-0.5"
        >
          {#each views as action (action.label)}
            {@render control(action, true)}
          {/each}
        </div>
      {/if}
      {#if shortcuts.length}
        <div class="shortcuts border-t border-outline">
          {@render split(shortcuts)}
        </div>
      {/if}
      {#each history as action (action.label)}
        <div class="border-t border-outline">
          {@render control(action, false)}
        </div>
      {/each}
    </section>

    {#if quickControls.length}
      <section aria-label="Quick controls" class="card compact-actions sm:col-start-1 sm:row-start-2">
        {#each quickControls as items (items[0].group)}
          <div class="border-outline not-first:border-t" class:lighting={items[0].group === 'Lighting'}>
            {@render split(items)}
          </div>
        {/each}
      </section>
    {/if}

    <div class="contents sm:col-start-2 sm:row-span-4 sm:row-start-1 sm:grid sm:content-start sm:gap-5">
      {@render list(board, 'Board')}
      {@render list(advanced, 'Advanced')}
    </div>

    {#if connection.length}
      <section aria-label="Connection" class="card sm:col-start-1 sm:row-start-3">
        {@render split(connection)}
      </section>
    {/if}
  </div>
{/snippet}

{#snippet split(items: AppHeaderAction[])}
  <div class="grid auto-cols-fr grid-flow-col divide-x divide-outline">
    {#each items as action (action.label)}
      {@render control(action, false)}
    {/each}
  </div>
{/snippet}

{#snippet list(items: AppHeaderAction[], name: string)}
  {#if items.length}
    <section aria-label={name} class="card divide-y divide-outline">
      {#each items as action (action.label)}
        {@render control(action, false)}
      {/each}
    </section>
  {/if}
{/snippet}

{#snippet control(action: AppHeaderAction, selector: boolean)}
  {@const detailId = `${titleId}-${action.label.replace(/[^a-zA-Z0-9]+/g, '-')}`}
  {@const description = action.pending
    ? 'Pending…'
    : action.checked === null
      ? 'Unknown'
      : action.disabled
        ? (action.detail ?? (action.unavailableReason ? undefined : 'Unavailable'))
        : action.detail}
  <PressButton
    aria-label={action.label}
    aria-current={action.selected ? 'page' : undefined}
    role={typeof action.checked === 'boolean' ? 'switch' : undefined}
    aria-checked={typeof action.checked === 'boolean' ? action.checked : undefined}
    aria-describedby={action.unavailableReason ? titleId + '-reason' : description ? detailId : undefined}
    aria-busy={action.pending || undefined}
    disabled={action.disabled || action.pending || action.checked === null}
    data-action-appearance={action.appearance}
    class={[
      'flex w-full min-w-0 touch-pan-y items-center gap-2 text-sm font-semibold focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60',
      selector ? 'min-h-11 justify-center rounded-md border px-1' : 'min-h-12 px-2.5 py-1.5 text-left',
      action.selected ? 'border-accent/60 bg-accent-soft text-on-accent-soft' : 'enabled:hover:bg-elevated',
      {
        'border-transparent': selector && !action.selected,
        'text-muted': !!action.unavailableReason,
        'bg-warning/5 text-warning': !action.unavailableReason && action.appearance === 'warning',
        'text-danger':
          !action.unavailableReason && (action.appearance === 'destructive' || action.appearance === 'danger'),
      },
    ]}
    onactivate={(source) => activate(action, source === 'keyboard')}
  >
    {#if action.icon}
      <Icon
        name={action.icon}
        class={`action-icon shrink-0 text-lg ${!action.selected && (!action.appearance || action.appearance === 'normal') ? 'text-muted' : ''}`}
      />
    {/if}
    <span class:min-w-0={!selector} class:flex-1={!selector} class="leading-tight wrap-anywhere">
      <span>{action.shortLabel ?? action.label}</span>
      {#if description}
        <span id={detailId} class="mt-0.5 block text-xs font-normal text-muted" class:text-balance={!!action.badge}>
          {description}
          {#if action.badge}<span class="sr-only">, {action.badge.label}</span>{/if}
        </span>
      {/if}
    </span>
    {#if action.badge}
      <span
        aria-hidden="true"
        class="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-on-accent-soft tabular-nums"
      >
        {action.badge.text}
      </span>
    {/if}
    {#if typeof action.checked === 'boolean'}
      <ToggleIndicator checked={action.checked} />
    {:else if !selector && action.checked !== null}
      <Icon name="chevron-right" class="action-chevron shrink-0 text-sm text-muted max-[340px]:hidden" />
    {/if}
  </PressButton>
{/snippet}

<style>
  .compact-actions {
    container: actions / inline-size;
  }

  @container actions (width < 21rem) {
    [role='group'] :global(.action-icon),
    .lighting :global(.action-icon),
    .shortcuts :global(.action-chevron) {
      display: none;
    }
    .compact-actions :global(button) {
      padding-inline: 0.375rem;
      gap: 0.25rem;
    }
  }

  .session-overlay {
    container: session / inline-size;
  }

  /* Keep labels readable at large text sizes on narrow phones. */
  @container session (width < 14rem) {
    header > div:first-child {
      flex-basis: 100%;
    }
    h2 {
      font-size: 1rem;
      line-height: 1.15;
    }
    .card :global(.action-icon) {
      display: none;
    }
    .card :global(button) {
      padding-inline: 0.375rem;
      gap: 0.25rem;
    }
  }

  .card {
    overflow: hidden;
    border: 1px solid var(--app-outline);
    border-radius: 0.75rem;
    background: var(--app-surface);
  }
</style>
