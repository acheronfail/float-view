<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { RemoteTiltAvailability, RemoteTiltInput } from '$lib/backend/contract';
  import {
    activateFromKeyboardOrAssistiveClick,
    activateFromPointer,
    isPrimaryPointerActivation,
  } from '$lib/ui/activation';
  import FullScreenOverlay from '$lib/ui/FullScreenOverlay.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import ToggleIndicator from '$lib/ui/ToggleIndicator.svelte';

  let {
    availability,
    angle,
    reverseDirection,
    onsaveDirection,
    oninput,
    onclose,
    onconfigure,
  }: {
    availability: RemoteTiltAvailability;
    angle: number | null;
    reverseDirection: boolean;
    onsaveDirection: (reversed: boolean) => Promise<boolean>;
    oninput: (request: RemoteTiltInput) => Promise<void>;
    onclose: () => void | Promise<void>;
    onconfigure?: () => void;
  } = $props();

  const updateIntervalMs = 50;

  const unavailableMessages = {
    configurationRequired: 'Apply Refloat configuration to enable Remote Tilt.',
    motorOutputUnavailable: 'Remote Tilt requires VESC remote motor output to be off.',
    notBalancing: 'Available while the board is balancing.',
    waitingForTelemetry: 'Waiting for board telemetry…',
    unavailable: 'Remote tilt is temporarily unavailable.',
  } as const;

  let position = $state(0);
  let failed = $state(false);
  let savingDirection = $state(false);
  let directionError = $state(false);
  let gesture: {
    id: string;
    reverseDirection: boolean;
    source: { pointer: number; origin: number; travel: number } | { key: string };
    timer: ReturnType<typeof setInterval>;
    pending: boolean;
  } | null = $state.raw(null);

  const ready = $derived(availability === 'ready');
  const canBegin = $derived(ready && !savingDirection);
  const canHold = $derived(!savingDirection && (ready || availability === 'waitingForTelemetry'));
  const canOperate = $derived(canBegin || (canHold && gesture !== null));
  const waiting = $derived(availability === 'waitingForTelemetry');
  const statusTone = $derived(
    ready && !failed
      ? 'border-accent/45 bg-accent/10 text-foreground'
      : waiting || (ready && failed)
        ? 'border-warning/45 bg-warning/10 text-foreground'
        : 'border-outline bg-surface text-foreground'
  );
  const message = $derived(
    availability === 'ready'
      ? failed
        ? 'Tilt input was interrupted. Press again to retry.'
        : 'Hold and drag. Release to center.'
      : unavailableMessages[availability]
  );
  const input = $derived(reverseDirection ? -position : position);
  const sliderValue = $derived(input === 0 ? 'Centered' : `${Math.abs(input)}% nose ${input > 0 ? 'down' : 'up'}`);
  const displayAngle = $derived(angle === null ? null : -angle);
  const formattedAngle = $derived(
    displayAngle === null ? '—' : `${displayAngle > 0 ? '+' : ''}${displayAngle.toFixed(1)}°`
  );

  function send(phase: 'begin' | 'update') {
    const current = gesture;
    if (!current || current.pending) return;
    if (!canHold || document.hidden || current.reverseDirection !== reverseDirection) {
      end();
      return;
    }
    current.pending = true;
    void oninput({ gestureId: current.id, phase, input }).then(
      () => {
        current.pending = false;
      },
      () => {
        if (gesture !== current) return;
        failed = true;
        end();
      }
    );
  }

  function begin(source: NonNullable<typeof gesture>['source'], initial: number) {
    if (!canBegin || document.hidden || gesture) return;
    position = initial;
    failed = false;
    gesture = {
      id: crypto.randomUUID(),
      reverseDirection,
      source,
      timer: setInterval(() => send('update'), updateIntervalMs),
      pending: false,
    };
    send('begin');
  }

  function end() {
    const current = gesture;
    if (!current) return;
    gesture = null;
    clearInterval(current.timer);
    position = 0;
    void oninput({ gestureId: current.id, phase: 'end' }).catch(() => {});
  }

  async function toggleDirection() {
    if (savingDirection) return;
    end();
    directionError = false;
    savingDirection = true;
    try {
      directionError = !(await onsaveDirection(!reverseDirection));
    } catch {
      directionError = true;
    } finally {
      savingDirection = false;
    }
  }

  function pointerDown(event: PointerEvent & { currentTarget: HTMLInputElement }) {
    if (!canBegin || gesture || !isPrimaryPointerActivation(event)) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.focus({ preventScroll: true });
    target.setPointerCapture(event.pointerId);
    begin({ pointer: event.pointerId, origin: event.clientY, travel: target.clientHeight / 2 }, 0);
  }

  function pointerMove(event: PointerEvent) {
    const source = gesture?.source;
    if (!source || !('pointer' in source) || source.pointer !== event.pointerId) return;
    position = Math.round(Math.max(-100, Math.min(100, ((source.origin - event.clientY) / source.travel) * 100)));
  }

  function pointerEnd(event: PointerEvent) {
    const source = gesture?.source;
    if (source && 'pointer' in source && source.pointer === event.pointerId) end();
  }

  function keyDown(event: KeyboardEvent) {
    const step = event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 10 : -10;
    if (!['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key))
      return;
    event.preventDefault();
    if (!canOperate || !event.key.startsWith('Arrow')) return;
    const source = gesture?.source;
    if (!source && !event.repeat) begin({ key: event.key }, step);
    else if (source && 'key' in source && source.key === event.key)
      position = Math.max(-100, Math.min(100, position + step));
  }

  function keyUp(event: KeyboardEvent) {
    const source = gesture?.source;
    if (source && 'key' in source && source.key === event.key) end();
  }

  function visibilityChanged() {
    if (document.hidden) end();
  }

  $effect(() => {
    const direction = reverseDirection;
    if (!canHold || (gesture && gesture.reverseDirection !== direction)) end();
  });

  onDestroy(end);
</script>

<svelte:window onblur={end} onpagehide={end} onkeyup={keyUp} />
<svelte:document onvisibilitychange={visibilityChanged} />

<FullScreenOverlay
  title="Remote tilt"
  titleId="remote-tilt-title"
  onclose={() => {
    end();
    return onclose();
  }}
>
  <div class="mx-auto flex w-full max-w-sm flex-col items-center px-4 py-4">
    <p
      id="remote-tilt-instructions"
      role="status"
      class="mb-6 flex min-h-14 w-full items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium {statusTone}"
    >
      {#if ready && !failed}
        <Icon name="check" class="shrink-0 text-base text-accent" />
      {:else if waiting}
        <Icon name="loader-circle" class="shrink-0 animate-spin text-base text-warning motion-reduce:animate-none" />
      {:else if ready}
        <Icon name="triangle-alert" class="shrink-0 text-base text-warning" />
      {:else}
        <Icon name="lock-keyhole" class="shrink-0 text-base text-muted" />
      {/if}
      <span>{message}</span>
    </p>

    <div class="mb-5 text-center">
      <p class="text-sm font-medium text-muted">Board tilt</p>
      <p class="mt-1 text-5xl leading-none font-semibold tracking-tight tabular-nums" aria-label="Board tilt">
        {formattedAngle}
      </p>
    </div>

    <p class="mb-2 text-sm font-semibold" class:text-muted={!ready}>{reverseDirection ? 'Nose up' : 'Nose down'}</p>
    <div
      class="relative h-[clamp(10rem,38dvh,22rem)] w-full touch-none overflow-hidden rounded-2xl border-2 select-none focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-accent {canOperate
        ? 'border-accent/65 bg-surface'
        : 'border-outline bg-canvas'}"
    >
      <div class="pointer-events-none absolute inset-0" aria-hidden="true">
        <div
          class="pointer-events-none absolute inset-y-0 left-1/2 w-12 -translate-x-1/2 bg-canvas/70"
          aria-hidden="true"
        >
          <span class="absolute inset-x-0 top-1/4 border-t border-outline/60"></span>
          <span class="absolute inset-x-0 top-3/4 border-t border-outline/60"></span>
        </div>
        {#if position !== 0}
          <div
            class="pointer-events-none absolute left-1/2 w-12 -translate-x-1/2 rounded-sm bg-accent/30"
            style:top={`${50 - Math.max(0, position) * 0.42}%`}
            style:height={`${Math.abs(position) * 0.42}%`}
            aria-hidden="true"
          ></div>
        {/if}
        <div class="pointer-events-none absolute inset-x-0 top-1/2 border-t border-outline" aria-hidden="true"></div>
        <div
          class="pointer-events-none absolute left-1/2 flex h-10 w-22 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-xl border shadow-sm {canOperate
            ? 'border-accent/70 bg-surface'
            : 'border-outline bg-canvas'}"
          style:top={`${50 - position * 0.42}%`}
          aria-hidden="true"
        >
          {#if canOperate}
            <span class="h-0.5 w-6 rounded-full bg-accent"></span>
          {:else}
            <Icon name="lock-keyhole" class="text-base text-muted" />
          {/if}
        </div>
      </div>
      <input
        aria-label="Remote tilt"
        aria-describedby="remote-tilt-instructions"
        aria-valuetext={sliderValue}
        aria-orientation="vertical"
        type="range"
        min="-100"
        max="100"
        value={position}
        disabled={!canOperate}
        class="absolute inset-0 m-0 h-full w-full touch-none opacity-0 enabled:cursor-ns-resize"
        onpointerdown={pointerDown}
        onpointermove={pointerMove}
        onpointerup={pointerEnd}
        onpointercancel={pointerEnd}
        onlostpointercapture={pointerEnd}
        onblur={end}
        onkeydown={keyDown}
      />
      {#if availability === 'configurationRequired' && onconfigure}
        <div class="absolute inset-px z-10 flex items-center justify-center rounded-2xl bg-canvas/80 px-4">
          <button
            type="button"
            class="min-h-11 touch-manipulation rounded-lg border border-outline bg-surface px-3 text-sm font-medium"
            onpointerdown={(event) => activateFromPointer(event, () => onconfigure?.())}
            onclick={(event) => activateFromKeyboardOrAssistiveClick(event, () => onconfigure?.())}
            >Set up Remote Tilt</button
          >
        </div>
      {/if}
    </div>
    <p class="mt-2 text-sm font-semibold" class:text-muted={!ready}>{reverseDirection ? 'Nose down' : 'Nose up'}</p>
    <p class="mt-5 text-center text-sm text-muted">The phone and physical remote share the board’s UART input.</p>
    <button
      type="button"
      role="switch"
      aria-checked={reverseDirection}
      aria-busy={savingDirection}
      class="mt-4 flex min-h-11 w-full touch-manipulation items-center justify-between gap-4 rounded-lg border border-outline bg-surface px-3 text-left text-sm"
      onpointerdown={(event) => activateFromPointer(event, toggleDirection)}
      onclick={(event) => activateFromKeyboardOrAssistiveClick(event, toggleDirection)}
    >
      <span>Reverse slider direction</span>
      <ToggleIndicator checked={reverseDirection} />
    </button>
    {#if directionError}
      <p role="alert" class="mt-2 text-center text-sm text-warning">Could not save slider direction. Try again.</p>
    {/if}
  </div>
</FullScreenOverlay>
