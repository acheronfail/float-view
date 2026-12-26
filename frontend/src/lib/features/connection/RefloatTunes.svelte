<script lang="ts">
  import PressButton from '$lib/ui/PressButton.svelte';
  import RefloatLoading from './RefloatLoading.svelte';
  import { onMount, tick } from 'svelte';
  import type {
    ActiveConnection,
    RefloatConfigurationField,
    RefloatConfigurationIdentity,
    RefloatConfigurationSchemaPage,
    RefloatConfigurationValues,
    RefloatConfigurationValue,
    RefloatTune,
    RefloatTuneSummary,
  } from '$lib/backend/contract';
  import { tuneCompatibilityVersion } from '$lib/backend/refloat-tune-version';
  import { backendState } from '$lib/backend/state.svelte';
  import InformationDialog from '$lib/ui/InformationDialog.svelte';
  import Menu from '$lib/ui/Menu.svelte';
  import MenuItem from '$lib/ui/MenuItem.svelte';
  import ConfirmDialog from '$lib/ui/ConfirmDialog.svelte';
  import { activateFromKeyboardOrAssistiveClick, activateFromPointer } from '$lib/ui/activation';
  import { sameRefloatIdentity, sameRefloatValue } from './refloat-configuration.svelte';
  import {
    tuneObservationTarget,
    observedTunes,
    captureCurrentRefloatTune,
    overwriteCurrentRefloatTune,
  } from './refloat-tunes';
  import { refloatConfigurationWriteUnavailableReason } from './live';
  import RefloatConfigurationDiff from './RefloatConfigurationDiff.svelte';

  let { connection }: { connection: ActiveConnection } = $props();
  let tunes = $state<RefloatTuneSummary[]>([]);
  let current = $state<RefloatConfigurationValues | null>(null);
  let compatible = $state.raw<RefloatTuneSummary[]>([]);
  let libraryComplete = $state(false);
  let loadMoreTarget = $state<HTMLElement>();
  let managing = $state(false);
  let managedTune = $state<RefloatTune | null>(null);
  let information = $state<string | null>(null);
  let informationTrigger = $state<HTMLElement>();
  let listLoading = $state(false);
  let nextCursor = $state<string | null>(null);
  let listLoaded = $state(false);
  const compatibleTuneIds = $derived(new Set(compatible.map((tune) => tune.tuneId)));
  const observationTarget = $derived(backendState.status === 'connected' ? tuneObservationTarget(connection) : null);
  let previewTarget = $state<string | null>(null);
  const preview = $derived(!!previewTarget && previewTarget === observationTarget);
  let compatibleIdentity = $state<RefloatConfigurationIdentity | null>(null);
  function incompatibility(tune: RefloatTuneSummary): string | null {
    if (!preview && (!current || !compatibleIdentity || !sameRefloatIdentity(current.identity, compatibleIdentity))) {
      return 'Read the board tune before applying.';
    }
    if (!compatibleTuneIds.has(tune.tuneId)) {
      const required = tuneCompatibilityVersion(tune.identity.packageVersion);
      const board = current?.identity.packageVersion ?? connection.refloatConfiguration?.packageVersion;
      if (!board) return 'This tune is unavailable for the connected board.';
      return required === tuneCompatibilityVersion(board)
        ? 'This tune uses a different configuration and cannot be applied to this board.'
        : `Requires Refloat ${required}. This board uses ${board}.`;
    }
    return null;
  }
  const hasMore = $derived(!libraryComplete && (!!compatibleIdentity || preview));
  $effect(() => {
    if (!loadMoreTarget || loading || listLoading || backendState.error || !hasMore || tunes.length >= 1000) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadTunes();
    });
    observer.observe(loadMoreTarget);
    return () => observer.disconnect();
  });
  let fields = $state<RefloatConfigurationField[]>([]);
  let loading = $state(false);
  let refreshing = $state(false);
  let retryRefresh = $state(false);
  let disposed = false;
  let switchError = $state<{ tuneId: string; message: string } | null>(null);
  let switchingTuneId = $state<string | null>(null);
  type BoardTarget = {
    identity: RefloatConfigurationIdentity;
    deviceId: string;
    route: string;
  };
  let board = $state<BoardTarget | null>(null);
  type Review = {
    tune: RefloatTune;
    current: RefloatConfigurationValues | null;
    target: BoardTarget;
    invalidated: boolean;
    recovery: 'read' | 'apply' | null;
    dismissed: boolean;
    trigger: HTMLElement;
  };
  let review = $state<Review | null>(null);
  const pendingApply = $derived(review?.dismissed ? null : review);
  const listBusy = $derived(
    (!current && !preview) ||
      !!review?.recovery ||
      refreshing ||
      loading ||
      listLoading ||
      !!switchingTuneId ||
      managing ||
      backendState.busy
  );
  let applyError = $state<string | null>(null);
  const checkMessage = 'Could not confirm whether the tune was applied. Check the board before trying again.';

  function targetChanged(target: BoardTarget) {
    const summary = connection.refloatConfiguration;
    if (
      backendState.status !== 'connected' ||
      connection.state !== 'ready' ||
      connection.deviceId !== target.deviceId ||
      JSON.stringify(connection.controllerConnection) !== target.route
    )
      return 'connection_changed';
    if (
      !summary ||
      summary.packageVersion !== target.identity.packageVersion ||
      summary.schemaFingerprint !== target.identity.schemaFingerprint ||
      summary.wireSignature !== target.identity.wireSignature
    )
      return 'identity_changed';
    return null;
  }

  function invalidate(pending: Review, reason: 'connection_changed' | 'identity_changed') {
    if (pending.invalidated) return;
    pending.invalidated = true;
    current = null;
    backendState.reportTuneEvent(reason);
  }

  $effect(() => {
    const pending = review;
    if (pending && !pending.invalidated) {
      const reason = targetChanged(pending.target);
      if (reason) invalidate(pending, reason);
      else if (!connection.refloatConfiguration?.currentLoaded && !pending.recovery) {
        pending.recovery = 'read';
        backendState.reportTuneEvent('current_lost');
      }
    }
    if (board && !loading && (targetChanged(board) || !connection.refloatConfiguration?.currentLoaded)) {
      current = null;
      status = null;
    }
  });
  const applyUnavailableReason = $derived(
    refloatConfigurationWriteUnavailableReason(connection, connection.refloatConfiguration, 'applyTune')
  );
  const interruptedApply = $derived(!!review?.invalidated && review.recovery === 'apply');
  const reconnecting = $derived(backendState.status !== 'connected' || connection.state !== 'ready');
  const canCheckBoard = $derived(
    !!review &&
      ((connection.refloatConfiguration?.availability === 'ready' && !targetChanged(review.target)) ||
        (review.invalidated &&
          connection.refloatConfiguration?.availability === 'deferred' &&
          targetChanged(review.target) !== 'connection_changed')) &&
      !connection.refloatConfiguration.pendingOperation
  );
  const canRecheck = $derived(interruptedApply && canCheckBoard);
  const interruptedMessage = $derived(
    canRecheck
      ? 'The connection dropped before we could confirm the tune. Check the board to see which settings are active.'
      : 'The connection dropped before we could confirm the tune. Reconnect to the same board to check its settings.'
  );
  const pendingApplyReason = $derived.by(() => {
    if (interruptedApply) return canRecheck ? null : interruptedMessage;
    if (pendingApply?.invalidated) return 'The board connection changed. Close this dialog and select the tune again.';
    if (pendingApply && !pendingApply.recovery) return incompatibility(pendingApply.tune) ?? applyUnavailableReason;
    return null;
  });
  const recoveryLabel = $derived(review?.recovery === 'apply' ? 'Check board' : 'Retry read');
  const recoveryMessage = $derived(
    review?.recovery === 'apply' ? checkMessage : 'Could not read the board’s current settings. Try reading again.'
  );
  function tuneChanges(
    before: Record<string, RefloatConfigurationValue>,
    after: Record<string, RefloatConfigurationValue>
  ) {
    return fields.flatMap((field) => {
      const previous = before[field.name];
      const next = after[field.name];
      return previous && next && sameRefloatValue(previous, next)
        ? []
        : [{ name: field.name, label: field.label, before: previous, after: next }];
    });
  }
  const applyChanges = $derived(
    pendingApply?.current ? tuneChanges(pendingApply.current.values, pendingApply.tune.values) : []
  );
  const applyHasChanges = $derived(applyChanges.length > 0);
  const applyMatchesCurrent = $derived(
    !!pendingApply?.current && !pendingApply.recovery && !applyHasChanges && !pendingApplyReason && !applyError
  );
  let saveConfirmation = $state(false);
  let saving = $state(false);
  let overwriteConfirmation = $state(false);
  let overwritePreview = $state<RefloatConfigurationValues | null>(null);
  let overwriting = $state(false);
  let overwriteError = $state<string | null>(null);
  let saveError = $state<string | null>(null);
  let renameError = $state<string | null>(null);
  let deleteError = $state<string | null>(null);
  let renameConfirmation = $state(false);
  let deleteConfirmation = $state(false);
  let name = $state('');
  let description = $state('');
  let status = $state<string | null>(null);

  const recognitionSource = $derived(review?.recovery ? null : current);
  let matches = $state.raw<Set<string>>(new Set());
  const orderedTunes = $derived(
    [...tunes].sort((a, b) => Number(matches.has(b.tuneId)) - Number(matches.has(a.tuneId)))
  );
  $effect(() => {
    if (previewTarget && !preview) {
      previewTarget = null;
      matches = new Set();
    }
  });

  // A review or verified write can replace current values without changing the library.
  async function updateMatches(source: RefloatConfigurationValues) {
    matches = new Set();
    const result = await observedTunes(
      (cursor) => backendState.observedTunePage(cursor),
      () => current !== source
    );
    if (result && current === source) matches = result.matches;
  }

  onMount(() => {
    void refreshTunes();
    return () => {
      disposed = true;
      if (review && !review.dismissed) backendState.reportTuneEvent('review_closed');
      review = null;
      settlement?.finish(false);
    };
  });

  export function hasVerifiedCurrent() {
    return preview || (!!recognitionSource && !!board && !targetChanged(board) && !switchingTuneId && !loading);
  }

  async function refreshObservation() {
    if (refreshing || loading || listLoading || review || backendState.busy || reconnecting) return;
    const device = connection.deviceId;
    const route = JSON.stringify(connection.controllerConnection);
    refreshing = true;
    retryRefresh = true;
    switchError = null;
    status = null;
    previewTarget = null;
    compatibleIdentity = null;
    matches = new Set();
    board = null;
    current = null;
    try {
      const refreshed = await backendState.refreshRefloatTune();
      await tick();
      if (!refreshed || disposed || reconnecting) return;
      // The reply can precede the snapshot that clears the pending read.
      if (!observationTarget && !(await waitForSettlement('observation'))) return;
      if (disposed || connection.deviceId !== device || JSON.stringify(connection.controllerConnection) !== route)
        return;
      await refreshTunes();
      retryRefresh = !preview;
    } finally {
      refreshing = false;
    }
  }

  async function initialize() {
    if (loading) return;
    review = null;
    previewTarget = null;
    matches = new Set();
    current = null;
    loading = true;
    const deviceId = connection.deviceId;
    const route = JSON.stringify(connection.controllerConnection);
    switchError = null;
    status = null;
    try {
      if (!(await backendState.openRefloatConfiguration())) return;
      const pages: RefloatConfigurationSchemaPage[] = [];
      let cursor: string | null = null;
      for (let count = 0; count < 64; count += 1) {
        const page = await backendState.refloatConfigurationSchema(cursor);
        if (!page) return;
        pages.push(page);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      if (cursor || !pages.length) return;
      fields = pages.flatMap((page) => page.fields).filter((field) => field.tunable);
      const loaded = await readCurrent(true);
      if (!loaded) return;
      board = { deviceId, route, identity: loaded.identity };
      await refreshTunes(loaded);
    } finally {
      loading = false;
    }
  }

  async function readCurrent(refresh: boolean) {
    const loaded = await backendState.readRefloatConfiguration('current', refresh);
    current = loaded;
    if (current && !loading) void updateMatches(current);
    return loaded;
  }

  async function refreshTunes(source = current) {
    const target = observationTarget;
    nextCursor = null;
    libraryComplete = false;
    compatibleIdentity = null;
    previewTarget = null;
    matches = new Set();
    listLoading = true;
    const result = target
      ? await observedTunes(
          (cursor) => backendState.observedTunePage(cursor),
          () => target !== observationTarget
        )
      : null;
    listLoading = false;
    if (!result || target !== observationTarget) {
      listLoaded = true;
      current = null;
      return;
    }
    compatible = result.items;
    matches = result.matches;
    tunes = compatible;
    if (source) compatibleIdentity = source.identity;
    else previewTarget = target;
    await loadTunes();
  }

  async function loadTunes() {
    if (listLoading || (!current && !preview)) return;
    listLoading = true;
    try {
      if (!libraryComplete && tunes.length < 1000) {
        const page = await backendState.listRefloatTunes(null, 50, nextCursor);
        if (!page) return;
        const existing = new Set(tunes.map((tune) => tune.tuneId));
        tunes = [...tunes, ...page.items.filter((tune) => !existing.has(tune.tuneId))].slice(0, 1000);
        nextCursor = page.nextCursor;
        libraryComplete = !nextCursor;
      }
      listLoaded = true;
    } finally {
      listLoading = false;
    }
  }

  async function selectTune(summary: RefloatTuneSummary, trigger: HTMLElement) {
    if (review || listBusy) return;
    const unavailable = preview && incompatibility(summary);
    if (unavailable) {
      backendState.reportUnavailableTune(summary.tuneId, 'not_listed');
      informationTrigger = trigger;
      information = unavailable;
      return;
    }
    if (preview) await initialize();
    if (!board || !current || !compatibleIdentity || targetChanged(board)) return;
    const reason = incompatibility(summary) ?? applyUnavailableReason;
    if (reason) {
      backendState.reportUnavailableTune(
        summary.tuneId,
        !compatibleIdentity || !sameRefloatIdentity(current.identity, compatibleIdentity)
          ? 'identity_unavailable'
          : !compatibleTuneIds.has(summary.tuneId)
            ? 'not_listed'
            : 'write_blocked'
      );
      informationTrigger = trigger;
      information = reason;
      return;
    }
    switchingTuneId = summary.tuneId;
    switchError = null;
    applyError = null;
    status = null;
    const target = board;
    try {
      const tune = await backendState.getRefloatTune(summary.tuneId);
      if (!tune) {
        switchError = { tuneId: summary.tuneId, message: backendState.error ?? 'Could not load tune. Try again.' };
        return;
      }
      review = {
        tune,
        current: null,
        target,
        invalidated: false,
        recovery: null,
        dismissed: false,
        trigger,
      };
      await refreshReview(review);
    } finally {
      switchingTuneId = null;
    }
  }

  type WaitingFor = 'observation' | 'read' | 'write' | 'applyTune';
  let settlement = $state<{ operation: WaitingFor; finish: (settled: boolean) => void } | null>(null);
  const readPending = $derived(
    connection.refloatConfiguration?.pendingOperation === 'readCurrent' ||
      (!!review?.recovery && !connection.refloatConfiguration?.currentLoaded)
  );
  $effect(() => {
    if (!settlement) return;
    const { operation, finish } = settlement;
    if (operation === 'observation') {
      if (reconnecting) finish(false);
      else if (observationTarget) finish(true);
    } else if (!review || review.invalidated) finish(false);
    else if (operation === 'read') {
      if (!readPending) finish(true);
    } else if (review.dismissed || backendState.busy || targetChanged(review.target)) finish(false);
    else if (connection.refloatConfiguration?.pendingOperation !== operation) finish(canCheckBoard);
  });

  function waitForSettlement(operation: WaitingFor) {
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => finish(false), 1500);
      function finish(settled: boolean) {
        clearTimeout(timer);
        settlement = null;
        resolve(settled);
      }
      settlement = { operation, finish };
    });
  }

  // A successful reply can arrive before state.changed clears this read. Never
  // wait out a different operation or replay the request on a replacement board.
  async function refreshReview(pending: Review) {
    const checking = pending.recovery;
    const loaded = await backendState.readRefloatConfiguration('current', true);
    await tick();
    if (review !== pending || pending.invalidated) return null;
    if (!loaded) {
      current = null;
      pending.recovery ??= 'read';
      applyError =
        checking === 'apply'
          ? 'Could not check whether the tune is active. Check the board before trying again.'
          : (backendState.error ?? recoveryMessage);
      backendState.reportTuneEvent(checking ? 'check_failed' : 'read_failed');
      return null;
    }
    if (pending.recovery !== checking) return null;
    if (readPending && !(await waitForSettlement('read'))) {
      if (pending !== review || pending.invalidated) return null;
      pending.recovery ??= 'read';
      applyError = 'The board is still busy. Read the current settings again.';
      backendState.reportTuneEvent('settle_timeout');
      return null;
    }
    if (review !== pending || pending.invalidated) return null;
    const reason = targetChanged(pending.target);
    if (reason || !sameRefloatIdentity(loaded.identity, pending.target.identity)) {
      invalidate(pending, reason ?? 'identity_changed');
      return null;
    }
    if (!connection.refloatConfiguration?.currentLoaded || pending.recovery !== checking) return null;

    const unchanged =
      checking === 'apply' && pending.current && !tuneChanges(pending.current.values, loaded.values).length;
    current = loaded;
    pending.current = loaded;
    pending.recovery = null;
    void updateMatches(current);
    const matches = !tuneChanges(loaded.values, pending.tune.values).length;

    if (checking) {
      backendState.reportTuneEvent(matches ? 'check_target' : unchanged ? 'check_previous' : 'check_other');
      if (matches && checking === 'apply') {
        status = `${pending.tune.name} is active.`;
        review = null;
      } else if (pending.dismissed) {
        review = null;
        status = matches
          ? `${pending.tune.name} is active.`
          : 'Board checked. Select a tune to review the differences.';
      } else if (!matches) {
        applyError = unchanged
          ? 'The board still has the previous settings. Review the differences before trying again.'
          : 'Review the updated differences before applying this tune.';
      }
    }
    return loaded;
  }

  async function confirmApply() {
    const pending = review;
    if (!pending || pendingApplyReason || switchingTuneId || backendState.busy) return;
    if (pending.invalidated && !canRecheck) return;
    if (pending.recovery === 'apply' && !canCheckBoard) return;
    switchingTuneId = pending.tune.tuneId;
    applyError = null;
    try {
      if (pending.invalidated) {
        if (connection.refloatConfiguration?.availability === 'deferred') {
          const summary = await backendState.openRefloatConfiguration();
          await tick();
          if (!summary || pending !== review || targetChanged(pending.target)) return;
        }
        // A reconnect permits a new read only. Discard the preview and return to
        // the list even if the board still differs, so applying needs a new review.
        review = { ...pending, current: null, invalidated: false, dismissed: true };
        await refreshReview(review);
        return;
      }
      const reviewed = pending.current;
      if (pending.dismissed || pending.recovery || !reviewed) {
        await refreshReview(pending);
        return;
      }
      backendState.reportTuneEvent('confirm_started');
      const loaded = await refreshReview(pending);
      if (!loaded || pending !== review || pending.invalidated || pending.recovery) return;
      if (pendingApplyReason || targetChanged(pending.target) || !connection.refloatConfiguration?.currentLoaded) {
        backendState.reportTuneEvent('write_blocked');
        return;
      }
      if (!applyHasChanges) {
        backendState.reportTuneEvent('already_active');
        return;
      }
      if (tuneChanges(reviewed.values, loaded.values).length) {
        applyError = 'Review the updated differences before applying this tune.';
        backendState.reportTuneEvent('review_changed');
        return;
      }
      const tune = pending.tune;
      backendState.reportTuneEvent('apply_submitted');
      const result = await backendState.applyRefloatTune(tune.tuneId, tune.revision, loaded.revision);
      if (!result) {
        backendState.reportTuneEvent('apply_unconfirmed');
        if (review !== pending) return;
        pending.recovery = 'apply';
        current = null;
        applyError = checkMessage;
        // A failure can arrive before the snapshot clearing our write. Never
        // wait through competing work or carry recovery across a reconnect.
        await tick();
        const operation = connection.refloatConfiguration?.pendingOperation;
        if (operation === 'write' || operation === 'applyTune') {
          if (!(await waitForSettlement(operation))) return;
        }
        if (review === pending && !pending.invalidated && !pending.dismissed && canCheckBoard && !backendState.busy) {
          await refreshReview(pending);
        }
      } else if ('rejected' in result) {
        backendState.reportTuneEvent('write_blocked');
        applyError = result.rejected;
      } else {
        backendState.reportTuneEvent('apply_confirmed');
        if (review !== pending || pending.invalidated || targetChanged(pending.target)) return;
        current = result;
        void updateMatches(current);
        review = null;
        status = `${tune.name} applied.`;
      }
    } finally {
      switchingTuneId = null;
    }
  }

  async function manageTune(tune: RefloatTuneSummary, action: 'rename' | 'delete' | 'overwrite') {
    if (loading || listLoading || switchingTuneId || managing || backendState.busy) return;
    if (action === 'overwrite' && preview) {
      await initialize();
      if (!current || !board || targetChanged(board) || incompatibility(tune)) return;
    }
    managing = true;
    try {
      managedTune = await backendState.getRefloatTune(tune.tuneId);
      if (!managedTune) return;
      if (action === 'rename') openRename();
      else if (action === 'overwrite') {
        if (incompatibility(managedTune)) return;
        overwriteError = null;
        overwritePreview = null;
        overwriteConfirmation = true;
        try {
          const loaded = await readCurrent(true);
          if (!loaded) {
            overwriteError = backendState.error ?? 'Could not read the current tune. Close this dialog and try again.';
          } else if (incompatibility(managedTune)) {
            overwriteError = incompatibility(managedTune);
          } else {
            overwritePreview = loaded;
          }
        } catch (error) {
          overwriteError = error instanceof Error ? error.message : 'Could not read the current tune. Try again.';
        }
      } else {
        deleteError = null;
        deleteConfirmation = true;
      }
    } finally {
      managing = false;
    }
  }

  async function openSave() {
    if (preview) await initialize();
    if (!board || !current || targetChanged(board)) return;
    saveError = null;
    name = '';
    description = '';
    saveConfirmation = true;
  }

  async function saveCurrent() {
    if (!name.trim() || saving) return;
    saving = true;
    saveError = null;
    try {
      const captured = await captureCurrentRefloatTune(
        backendState,
        name.trim(),
        description.trim() || null,
        fields.map((field) => field.name)
      );
      if (!captured) {
        saveError = backendState.error ?? 'Could not save tune. Try again.';
        return;
      }
      current = captured.current;
      saveConfirmation = false;
      status = `${captured.tune.name} saved.`;
      await refreshTunes(captured.current);
    } catch (error) {
      saveError = error instanceof Error ? error.message : 'Could not save tune. Try again.';
    } finally {
      saving = false;
    }
  }

  async function overwrite() {
    if (!managedTune || !overwritePreview || overwriting) return;
    overwriting = true;
    overwriteError = null;
    try {
      const captured = await overwriteCurrentRefloatTune(
        {
          updateRefloatTune: (...args) => backendState.updateRefloatTune(...args),
          readRefloatConfiguration: async () => {
            const reviewed = overwritePreview;
            const loaded = await readCurrent(true);
            if (loaded && reviewed && sameRefloatIdentity(loaded.identity, reviewed.identity)) {
              overwritePreview = loaded;
              if (
                fields.some((field) => {
                  const before = reviewed.values[field.name];
                  const after = loaded.values[field.name];
                  return !before || !after || !sameRefloatValue(before, after);
                })
              ) {
                throw new Error('The board’s tune changed. Review the updated differences before overwriting.');
              }
            }
            return loaded;
          },
        },
        managedTune,
        fields.map((field) => field.name),
        overwritePreview.identity
      );
      if (!captured) {
        overwriteError = backendState.error ?? 'Could not overwrite tune. Try again.';
        return;
      }
      current = captured.current;
      managedTune = captured.tune;
      overwriteConfirmation = false;
      status = `${captured.tune.name} saved.`;
      await refreshTunes(captured.current);
    } catch (error) {
      overwriteError = error instanceof Error ? error.message : 'Could not overwrite tune. Try again.';
    } finally {
      overwriting = false;
    }
  }

  function openRename() {
    if (!managedTune) return;
    name = managedTune.name;
    description = managedTune.description ?? '';
    renameError = null;
    renameConfirmation = true;
  }

  async function rename() {
    if (!managedTune || !name.trim()) return;
    renameError = null;
    const updated = await backendState.updateRefloatTune(
      managedTune.tuneId,
      managedTune.revision,
      name.trim(),
      description.trim() || null,
      managedTune.values
    );
    if (!updated) {
      renameError = backendState.error ?? 'Could not rename tune. Try again.';
      return;
    }
    managedTune = updated;
    renameConfirmation = false;
    status = 'Changes saved.';
    await refreshTunes();
  }

  async function remove() {
    if (!managedTune) return;
    deleteError = null;
    if (!(await backendState.deleteRefloatTune(managedTune.tuneId, managedTune.revision))) {
      deleteError = backendState.error ?? 'Could not delete tune. Try again.';
      return;
    }
    const deletedName = managedTune.name;
    managedTune = null;
    deleteConfirmation = false;
    status = `${deletedName} deleted.`;
    await refreshTunes();
  }
</script>

{#if review?.dismissed && review.recovery && (!review.invalidated || canRecheck || (interruptedApply && reconnecting))}
  <p role="alert" class="mb-2 text-warning">
    {interruptedApply ? interruptedMessage : (applyError ?? recoveryMessage)}
  </p>
  {#if !interruptedApply || canRecheck}
    <button
      type="button"
      class="mb-3 touch-manipulation rounded-lg bg-elevated px-4 py-2 disabled:opacity-50"
      disabled={!!switchingTuneId || backendState.busy || (review.recovery === 'apply' && !canCheckBoard)}
      onpointerdown={(event) => activateFromPointer(event, confirmApply)}
      onclick={(event) => activateFromKeyboardOrAssistiveClick(event, confirmApply)}
      >{switchingTuneId ? 'Checking…' : recoveryLabel}</button
    >
  {/if}
{:else if !refreshing && (backendState.error || (!current && !preview && listLoaded && !loading && !listLoading)) && !switchError && !saveConfirmation && !renameConfirmation && !deleteConfirmation && !overwriteConfirmation && !pendingApply}
  <p role="alert" class="text-warning">{backendState.error ?? 'Read the board’s current settings again.'}</p>
  <PressButton
    class="mb-3 touch-manipulation rounded-lg bg-elevated px-4 py-2"
    disabled={loading || listLoading || backendState.busy || reconnecting}
    onactivate={retryRefresh ? refreshObservation : initialize}>Retry</PressButton
  >
{/if}
{#if status}<p role="status" class="mb-3 rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-success">
    {status}
  </p>{/if}

{#if loading}<RefloatLoading />{/if}
<section class="grid content-start gap-3">
  <div class="flex gap-2">
    <PressButton
      class="touch-manipulation rounded-md border border-outline px-4 py-2 disabled:opacity-50"
      disabled={listBusy}
      aria-busy={refreshing}
      onactivate={refreshObservation}>{refreshing ? 'Refreshing…' : 'Refresh'}</PressButton
    >
    <button
      type="button"
      class="flex-1 touch-manipulation rounded-md bg-accent-fill px-4 py-2 text-on-accent disabled:opacity-50"
      disabled={listBusy}
      onpointerdown={(event) => activateFromPointer(event, openSave)}
      onclick={(event) => activateFromKeyboardOrAssistiveClick(event, openSave)}>Save tune</button
    >
  </div>
  <div class="grid gap-3" aria-label="Saved tunes">
    {#each orderedTunes as tune (tune.tuneId)}
      {@const reason = incompatibility(tune)}
      {@const active = !reason && !review?.recovery && matches.has(tune.tuneId)}
      <div>
        <div
          class="flex rounded-xl border bg-elevated"
          class:border-accent={active}
          class:border-outline={!active}
          data-tune-id={tune.tuneId}
          data-compatible={!reason}
        >
          <button
            type="button"
            aria-busy={switchingTuneId === tune.tuneId}
            aria-describedby={reason ? `tune-${tune.tuneId}-compatibility` : undefined}
            disabled={listBusy}
            class="min-w-0 flex-1 touch-pan-y rounded-l-xl p-4 text-left disabled:opacity-50"
            class:text-muted={!!reason}
            class:opacity-60={!!reason}
            aria-haspopup="dialog"
            onpointerdown={(event) => {
              const trigger = event.currentTarget;
              activateFromPointer(event, () => selectTune(tune, trigger));
            }}
            onclick={(event) => {
              const trigger = event.currentTarget;
              activateFromKeyboardOrAssistiveClick(event, () => selectTune(tune, trigger));
            }}
          >
            <span class="flex flex-wrap items-center justify-between gap-2">
              <strong class="break-words">{tune.name}</strong>
              <span
                class="rounded-full border px-2 py-0.5 text-xs whitespace-nowrap"
                class:border-outline={!!reason}
                class:text-muted={!!reason}
                class:border-accent={!reason}
                class:text-accent={!reason}>Refloat {tuneCompatibilityVersion(tune.identity.packageVersion)}</span
              >
            </span>
            {#if tune.description}<span class="mt-1 block text-sm">{tune.description}</span>{/if}
            <span class="mt-2 block text-xs" id={`tune-${tune.tuneId}-compatibility`}>
              {#if switchingTuneId === tune.tuneId}{pendingApply ? 'Working…' : 'Loading…'}{:else if active}<span
                  class="inline-flex items-center gap-1 font-semibold text-accent"
                  ><span class="i-lucide-check" aria-hidden="true"></span>Active</span
                >{:else if reason}Unavailable{:else}Tap to review{/if}
            </span>
          </button>
          <Menu label={`Options for ${tune.name}`} variant="card" disabled={listBusy}>
            {#snippet children(closeMenu)}
              <MenuItem
                label="Overwrite"
                disabled={!!reason || overwriting}
                onactivate={() => {
                  closeMenu();
                  return manageTune(tune, 'overwrite');
                }}
              />
              <MenuItem
                label="Rename"
                onactivate={() => {
                  closeMenu();
                  return manageTune(tune, 'rename');
                }}
              />
              <MenuItem
                label="Delete"
                appearance="destructive"
                onactivate={() => {
                  closeMenu();
                  return manageTune(tune, 'delete');
                }}
              />
            {/snippet}
          </Menu>
        </div>
        {#if switchError?.tuneId === tune.tuneId}<p role="alert" class="mt-2 text-sm text-warning">
            {switchError.message}
          </p>{/if}
      </div>
    {:else}
      {#if !loading && listLoaded}<p class="py-4 text-center text-sm text-muted">No saved tunes.</p>{/if}
    {/each}
    {#if !loading && listLoading}<p role="status" class="text-sm text-muted">Loading…</p>{/if}
    {#if hasMore && tunes.length < 1000 && !backendState.error}<div
        bind:this={loadMoreTarget}
        class="h-1"
        aria-hidden="true"
      ></div>
    {:else if hasMore && tunes.length >= 1000}<p class="text-sm text-muted">Showing the first 1,000 tunes.</p>{/if}
  </div>
</section>

<InformationDialog
  open={information !== null}
  titleId="tune-unavailable-title"
  title="Tune unavailable"
  description={information ?? ''}
  returnFocus={informationTrigger}
  onclose={() => {
    information = null;
  }}
/>

<ConfirmDialog
  open={pendingApply !== null}
  titleId="refloat-tune-apply-title"
  contentLabel="Apply tune comparison"
  returnFocus={pendingApply?.trigger}
  title={applyMatchesCurrent
    ? `${pendingApply?.tune.name ?? 'Tune'} is already active`
    : `Apply ${pendingApply?.tune.name ?? 'tune'}?`}
  description={applyMatchesCurrent
    ? undefined
    : connection.latestSample?.rideState !== 'idle'
      ? 'The board is not idle. Applying a tune can cause the board to cut out momentarily. Review the changes before applying.'
      : 'Replace the board’s current tune with this saved tune.'}
  cancelLabel={interruptedApply ? 'Close' : applyMatchesCurrent ? 'Done' : 'Cancel'}
  showConfirm={!applyMatchesCurrent && (!interruptedApply || canRecheck)}
  confirmLabel={pendingApply?.recovery || !pendingApply?.current ? recoveryLabel : 'Apply tune'}
  appearance={connection.latestSample?.rideState !== 'idle' ? 'warning' : 'normal'}
  busy={!!switchingTuneId || backendState.busy}
  busyLabel={pendingApply?.recovery === 'apply'
    ? 'Checking…'
    : pendingApply?.current && !pendingApply.recovery
      ? 'Applying…'
      : 'Reading…'}
  confirmDisabled={!!pendingApplyReason ||
    (pendingApply?.recovery === 'apply' && !canCheckBoard) ||
    (!!pendingApply?.current && !pendingApply.recovery && !applyHasChanges)}
  error={switchingTuneId
    ? null
    : interruptedApply
      ? interruptedMessage
      : (pendingApplyReason ?? applyError ?? (pendingApply?.recovery ? recoveryMessage : null))}
  onconfirm={confirmApply}
  oncancel={() => {
    if (review && !applyMatchesCurrent) backendState.reportTuneEvent('review_closed');
    if (review?.recovery && (!review.invalidated || interruptedApply)) review.dismissed = true;
    else review = null;
    applyError = null;
  }}
>
  {#if pendingApply?.current && !pendingApply.recovery}
    <RefloatConfigurationDiff
      {fields}
      changes={applyChanges}
      label="Tune differences"
      emptyMessage="This saved tune already matches the board’s current tune."
      beforeLabel="Current board"
      afterLabel="Saved tune"
    />
  {:else if switchingTuneId}
    <p role="status" class="text-sm text-muted">Reading current tune…</p>
  {/if}
</ConfirmDialog>

<ConfirmDialog
  open={saveConfirmation}
  titleId="refloat-tune-save-title"
  title="Save current tune"
  confirmLabel="Save tune"
  busy={saving || backendState.busy}
  confirmDisabled={!name.trim()}
  error={saveError}
  onconfirm={saveCurrent}
  oncancel={() => {
    saveConfirmation = false;
  }}
>
  <div class="grid gap-3">
    <label class="text-sm">
      <span class="mb-1 block text-muted">Name</span>
      <input class="w-full rounded-md border border-outline bg-elevated px-3 py-2" maxlength="128" bind:value={name} />
    </label>
    <label class="text-sm">
      <span class="mb-1 block text-muted">Description (optional)</span>
      <textarea
        class="w-full rounded-md border border-outline bg-elevated px-3 py-2"
        maxlength="1024"
        rows="3"
        bind:value={description}
      ></textarea>
    </label>
  </div>
</ConfirmDialog>

<ConfirmDialog
  open={renameConfirmation}
  titleId="refloat-tune-rename-title"
  title="Rename tune"
  confirmLabel="Save"
  busy={backendState.busy}
  confirmDisabled={!name.trim()}
  error={renameError}
  onconfirm={rename}
  oncancel={() => {
    renameConfirmation = false;
  }}
>
  <div class="grid gap-3">
    <label class="text-sm">
      <span class="mb-1 block text-muted">Name</span>
      <input class="w-full rounded-md border border-outline bg-elevated px-3 py-2" maxlength="128" bind:value={name} />
    </label>
    <label class="text-sm">
      <span class="mb-1 block text-muted">Description (optional)</span>
      <textarea
        class="w-full rounded-md border border-outline bg-elevated px-3 py-2"
        maxlength="1024"
        rows="3"
        bind:value={description}
      ></textarea>
    </label>
  </div>
</ConfirmDialog>

<ConfirmDialog
  open={deleteConfirmation}
  titleId="refloat-tune-delete-title"
  title="Delete {managedTune?.name ?? 'tune'}?"
  description="The board’s tune will stay unchanged."
  confirmLabel="Delete tune"
  appearance="destructive"
  busy={backendState.busy}
  error={deleteError}
  onconfirm={remove}
  oncancel={() => {
    deleteConfirmation = false;
  }}
/>

<ConfirmDialog
  open={overwriteConfirmation}
  titleId="refloat-tune-overwrite-title"
  contentLabel="Overwrite tune comparison"
  title="Overwrite {managedTune?.name ?? 'tune'}?"
  description="Replace this saved tune with the board’s current tune."
  confirmLabel="Overwrite"
  busy={managing || overwriting || backendState.busy}
  confirmDisabled={!overwritePreview}
  error={overwriteError}
  onconfirm={overwrite}
  oncancel={() => {
    overwriteConfirmation = false;
  }}
>
  {#if overwritePreview}
    <RefloatConfigurationDiff
      {fields}
      changes={tuneChanges(managedTune?.values ?? {}, overwritePreview.values)}
      label="Tune differences"
      emptyMessage="No differences. This saved tune already matches the board’s current tune."
      beforeLabel="Saved"
      afterLabel="Current board"
    />
  {:else if managing}
    <p role="status" class="text-sm text-muted">Reading current tune…</p>
  {/if}
</ConfirmDialog>
