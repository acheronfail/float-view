<script lang="ts">
  import { bmsReadings } from '$lib/features/connection/battery';
  import { createMotion } from '$lib/ui/motion';
  import { getContext, onDestroy, onMount, tick } from 'svelte';
  import { UI_RESTORATION, type UiRestoration, uiDiagnostic } from '$lib/app/ui-restoration.svelte';
  import type { LiveViewMode, UiSurface } from '$lib/backend/contract';
  import { goto } from '$app/navigation';
  import { connectionReturnHref } from '$lib/app/connection-navigation';
  import { APP_HEADER_CONTEXT, type AppHeaderContext } from '$lib/app/header';
  import { backendState } from '$lib/backend/state.svelte';
  import type { RefloatControl } from '$lib/backend/contract';
  import BoardEditor from '$lib/features/boards/BoardEditor.svelte';
  import RefloatCompatibilityDialog from '$lib/features/connection/RefloatCompatibilityDialog.svelte';
  import ControllerSelection from '$lib/features/connection/ControllerSelection.svelte';
  import SwipeAction from '$lib/app/SwipeAction.svelte';
  import DetailedView from '$lib/features/connection/DetailedView.svelte';
  import FlywheelModeOverlay from '$lib/features/connection/FlywheelModeOverlay.svelte';
  import RefloatConfigurationEditor from '$lib/features/connection/RefloatConfigurationEditor.svelte';
  import SpeedCalibration from '$lib/features/connection/SpeedCalibration.svelte';
  import { observedTunes, tuneLabel, tuneObservationTarget } from '$lib/features/connection/refloat-tunes';
  import RefloatTunes from '$lib/features/connection/RefloatTunes.svelte';
  import { RefloatConfigurationController } from '$lib/features/connection/refloat-configuration.svelte';
  import { chargeActivity } from '$lib/features/connection/charge-activity.svelte';
  import { hasFaultHistory, liveStatus } from '$lib/features/connection/live-status';
  import { lightingMenuActions } from '$lib/features/connection/lighting';
  import { createAlertLog } from '$lib/features/connection/alert-log.svelte';
  import { alertPreview } from '$lib/features/connection/alert-log';
  import AnnouncementHistory from '$lib/features/connection/AnnouncementHistory.svelte';
  import FaultHistory from '$lib/features/connection/FaultHistory.svelte';
  import LiveCharts from '$lib/features/connection/LiveCharts.svelte';
  import CustomView from '$lib/features/connection/CustomView.svelte';
  import LiveWarnings from '$lib/features/connection/LiveWarnings.svelte';
  import { createLiveHistory } from '$lib/features/connection/live-history.svelte';
  import LiveView from '$lib/features/connection/LiveView.svelte';
  import Diagnostics from '$lib/features/settings/Diagnostics.svelte';
  import BmsView from '$lib/features/connection/BmsView.svelte';
  import { bmsMenuVisible } from '$lib/features/connection/bms';
  import {
    canOpenRefloat,
    controllerShutdownConfirmation,
    controllerShutdownDisabled,
    flywheelDisableUnavailable,
    flywheelOverlayVisible,
    refloatControlConfirmation,
    refloatMenuActions,
    shouldConfirmDisconnect,
    type RefloatControlConfirmation,
  } from '$lib/features/connection/live';
  import FullScreenOverlay from '$lib/ui/FullScreenOverlay.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import ConfirmDialog from '$lib/ui/ConfirmDialog.svelte';
  import RideLocationControl from '$lib/features/connection/RideLocationControl.svelte';
  import RemoteTilt from '$lib/features/connection/RemoteTilt.svelte';

  const motion = createMotion();

  const viewOptions = [
    { type: 'normal', displayName: 'Live View', label: 'Live', icon: 'layout-dashboard' },
    { type: 'detailed', displayName: 'Detailed View', label: 'Detailed', icon: 'list' },
    { type: 'custom', displayName: 'Custom View', label: 'Custom', icon: 'panels-top-left' },
  ] as const;
  type View = LiveViewMode;

  const restoration = getContext<UiRestoration>(UI_RESTORATION);
  let presentationReady = $state(false);
  let view = $state<View>('normal');
  let viewReady = $state(false);
  let viewPending = $state(false);
  let viewError = $state<string | null>(null);
  let viewGeneration = 0;
  let checkpointView: { identity: string; mode: View } | undefined;
  let dashboard = $state<HTMLElement>();
  let customView = $state<CustomView>();
  const history = createLiveHistory();
  let speedCalibrationOpen = $state(false);
  $effect(() => {
    if (speedCalibrationOpen && !connection) speedCalibrationOpen = false;
  });
  let configuration = $state<{ savedDeviceId: string; batteryOnly: boolean; trigger?: HTMLButtonElement } | null>(null);
  let liveChartsOpen = $state(false);
  let announcementHistoryOpen = $state(false);
  let faultHistoryOpen = $state(false);
  let bmsTrigger: HTMLButtonElement | undefined;
  let bmsOpen = $state(false);
  let locationOpen = $state(false);
  let refloatConfigurationOpen = $state(false);
  let refloatTunesOpen = $state(false);
  let remoteTiltBoard = $state<string | null>(null);
  let remoteTiltSetupBoard = $state<string | null>(null);
  let disconnectConfirmationOpen = $state(false);
  let connectionIssueConfirmationOpen = $state(false);
  let firmwareUnsupportedConfirmationOpen = $state(false);
  let confirmationError = $state<string | null>(null);
  let flywheelError = $state<string | null>(null);
  let disconnecting = $state(false);
  let shutdownConfirmationOpen = $state(false);
  let refloatConfirmation = $state<RefloatControlConfirmation | null>(null);
  let editor = $state<BoardEditor>();
  const appHeader = getContext<AppHeaderContext>(APP_HEADER_CONTEXT);
  const alertLog = createAlertLog(() => appHeader.menuOpen || announcementHistoryOpen);
  const headerOwner = '/live';
  const connection = $derived(backendState.snapshot?.activeConnection);
  let tuneLibrary = $state<RefloatTunes>();
  let tunesFromWidget = false;
  let unverifiedTune = $state(false);
  const tuneBoard = $derived(
    backendState.status === 'connected' && connection?.state === 'ready'
      ? JSON.stringify([connection.deviceId, connection.controllerConnection])
      : null
  );
  $effect(() => {
    void tuneBoard;
    unverifiedTune = false;
  });
  let currentTune = $state('Unknown');
  const tuneAvailable = $derived(
    !!tuneBoard &&
      !!connection &&
      canOpenRefloat(connection.refloatConfiguration, true) &&
      !flywheelOverlayVisible(connection)
  );
  const tuneTarget = $derived(
    unverifiedTune || !tuneAvailable || refloatTunesOpen || refloatConfigurationOpen
      ? null
      : tuneObservationTarget(connection)
  );
  $effect(() => {
    // Track the stable target, never the stream of telemetry snapshots.
    const target = tuneTarget;
    currentTune = 'Unknown';
    if (!target) return;
    let cancelled = false;
    currentTune = 'Checking…';
    void observedTunes(
      (cursor) => backendState.observedTunePage(cursor),
      () => cancelled
    ).then((result) => {
      if (!cancelled) currentTune = tuneLabel(result && result.items.filter((t) => result.matches.has(t.tuneId)));
    });
    return () => {
      cancelled = true;
    };
  });

  const remoteTiltAvailability = $derived(
    backendState.status === 'connected' && connection?.state === 'ready'
      ? (connection.refloatControls?.remoteTilt ?? 'unavailable')
      : 'unavailable'
  );
  $effect(() => {
    if (remoteTiltBoard && (remoteTiltBoard !== connection?.deviceId || flywheelOverlayVisible(connection))) {
      remoteTiltBoard = null;
    }
  });
  const savedViewTarget = $derived(connection?.trackingMode === 'saved' ? connection.savedDeviceId : null);
  const viewIdentity = $derived(connection ? `${connection.deviceId}:${savedViewTarget ?? 'guest'}` : null);
  $effect(() => {
    if (!presentationReady) return;
    const identity = viewIdentity;
    const target = savedViewTarget;
    const generation = ++viewGeneration;
    viewPending = false;
    viewError = null;
    view = 'normal';
    viewReady = !target;
    if (checkpointView?.identity === identity) {
      view = checkpointView.mode;
      checkpointView = undefined;
      viewReady = true;
    } else if (target) {
      void backendState
        .readBoardProfile(target)
        .then((profile) => {
          if (generation !== viewGeneration) return;
          view = profile.values.lastLiveView ?? 'normal';
        })
        .catch(() => {
          if (generation === viewGeneration)
            viewError = 'Could not restore this board’s view. Select a view to try again.';
        })
        .finally(() => {
          if (generation === viewGeneration) viewReady = true;
        });
    }
    return () => {
      viewGeneration++;
    };
  });

  async function selectView(next: View) {
    if (!viewReady || viewPending || (view === next && !viewError)) return;
    const generation = viewGeneration;
    const target = savedViewTarget;
    viewPending = true;
    try {
      if (customView && !(await customView.requestLeave())) return;
      if (generation !== viewGeneration) return;
      if (target) await backendState.saveLastLiveView(target, next);
      if (generation !== viewGeneration) return;
      view = next;
      viewError = null;
    } catch {
      if (generation === viewGeneration)
        viewError = 'Could not save this board’s view. Select the view again to retry.';
    } finally {
      if (generation === viewGeneration) viewPending = false;
    }
  }
  const refloatDeviceId = $derived(connection?.deviceId ?? '');
  const refloatConfiguration = $derived(new RefloatConfigurationController(backendState, refloatDeviceId));
  onMount(() => {
    const checkpoint = restoration.take('live');
    if (checkpoint?.live && checkpoint.live.deviceId === connection?.deviceId) {
      view =
        checkpoint.live.mode === 'custom' &&
        (!connection?.savedDeviceId ||
          connection.trackingMode !== 'saved' ||
          checkpoint.live.savedDeviceId !== connection.savedDeviceId)
          ? 'normal'
          : checkpoint.live.mode;
      checkpointView = { identity: viewIdentity!, mode: view };
      const surface = checkpoint.surface;
      const blocked =
        flywheelOverlayVisible(connection) ||
        connection?.state === 'selecting_controller' ||
        !!connection?.connectionIssue ||
        connection?.firmware?.supported === false;
      if (surface && !blocked) {
        switch (surface.kind) {
          case 'announcementHistory':
            announcementHistoryOpen = true;
            break;
          case 'faultHistory':
            faultHistoryOpen = true;
            break;
          case 'liveCharts':
            liveChartsOpen = true;
            break;
          case 'bmsDetails':
            bmsOpen = !!connection && bmsMenuVisible(connection.bms);
            break;
          case 'refloatConfiguration':
            refloatConfigurationOpen = canOpenRefloat(connection?.refloatConfiguration);
            break;
          case 'refloatTunes':
            refloatTunesOpen = canOpenRefloat(connection?.refloatConfiguration, true);
            break;
          case 'boardConfiguration':
            if (
              surface.savedDeviceId === connection?.savedDeviceId &&
              backendState.savedDevices.some((d) => d.savedDeviceId === surface.savedDeviceId)
            )
              configuration = { savedDeviceId: surface.savedDeviceId, batteryOnly: surface.batteryOnly };
            break;
        }
      } else if (surface) uiDiagnostic('surface_unavailable', 'live', surface.kind);
    }
    presentationReady = true;
  });
  $effect(() => {
    if (!presentationReady || !viewReady) return;
    let surface: UiSurface | null = configuration
      ? {
          kind: 'boardConfiguration',
          savedDeviceId: configuration.savedDeviceId,
          batteryOnly: configuration.batteryOnly,
        }
      : announcementHistoryOpen
        ? { kind: 'announcementHistory' }
        : faultHistoryOpen
          ? { kind: 'faultHistory' }
          : liveChartsOpen
            ? { kind: 'liveCharts' }
            : bmsOpen
              ? { kind: 'bmsDetails' }
              : refloatConfigurationOpen
                ? { kind: 'refloatConfiguration' }
                : refloatTunesOpen
                  ? { kind: 'refloatTunes' }
                  : null;
    if (flywheelOverlayVisible(connection)) surface = null;
    restoration.present(
      '#/live',
      connection
        ? {
            deviceId: connection.deviceId,
            mode: view,
            ...(view === 'custom' && connection.savedDeviceId ? { savedDeviceId: connection.savedDeviceId } : {}),
          }
        : null,
      surface
    );
  });
  const sample = $derived(connection?.latestSample);
  const live = $derived(connection?.state === 'ready');
  const savedDevice = $derived(
    backendState.savedDevices.find((device) => device.savedDeviceId === connection?.savedDeviceId)
  );

  const refloatCompatibility = $derived(
    connection?.connectionIssue?.code === 'unsupported_refloat'
      ? connection.connectionIssue.refloatCompatibility
      : undefined
  );
  const connectionIssueKey = $derived(
    connection?.connectionIssue
      ? `${connection.deviceId}:${connection.connectionIssue.code}:${refloatCompatibility?.reportedVersion ?? ''}`
      : null
  );
  const unsupportedFirmwareKey = $derived(
    connection?.firmware?.supported === false
      ? `${connection.deviceId}:${connection.firmware.vescVersion}:${connection.firmware.packageVersion}`
      : null
  );

  let lastConnectionIssueKey = $state<string | null>(null);
  let lastUnsupportedFirmwareKey = $state<string | null>(null);

  $effect(() => {
    const issueKey = connectionIssueKey;
    if (!issueKey) {
      connectionIssueConfirmationOpen = false;
      lastConnectionIssueKey = null;
    } else if (issueKey !== lastConnectionIssueKey) {
      confirmationError = null;
      connectionIssueConfirmationOpen = true;
      lastConnectionIssueKey = issueKey;
    }
  });

  $effect(() => {
    if (refloatConfigurationOpen) refloatConfiguration.reconcile(connection?.refloatConfiguration ?? null);
  });

  $effect(() => {
    const firmwareKey = unsupportedFirmwareKey;
    if (!firmwareKey) {
      firmwareUnsupportedConfirmationOpen = false;
      lastUnsupportedFirmwareKey = null;
    } else if (firmwareKey !== lastUnsupportedFirmwareKey) {
      confirmationError = null;
      firmwareUnsupportedConfirmationOpen = true;
      lastUnsupportedFirmwareKey = firmwareKey;
    }
  });

  let nowMs = $state(Date.now());
  const preview = $derived(alertPreview(alertLog.entries, alertLog.failed, nowMs));
  onMount(() => {
    const timer = setInterval(() => (nowMs = Date.now()), 1_000);
    return () => clearInterval(timer);
  });
  const charge = chargeActivity(
    () => connection,
    () => Math.max(nowMs, Date.now())
  );
  const activity = $derived(charge.label);
  const deviceState = $derived(
    liveStatus(
      connection?.state,
      sample,
      activity,
      connection?.batteryWarning,
      bmsReadings(connection, Math.max(nowMs, Date.now()))
    )
  );

  $effect(() => {
    if (!connection) {
      appHeader.set(headerOwner, { title: 'Live board', subtitle: 'Recovering connection…' });
      return;
    }

    const locationStatus = backendState.snapshot?.location.status;
    const activeFault =
      sample?.firmwareFault != null ||
      sample?.fatalErrorLatched === true ||
      sample?.imuTimeoutActive === true ||
      connection.refloatControls?.fatalErrorLatched === true;
    const faultDetail = sample?.imuTimeoutActive
      ? 'IMU timeout'
      : sample?.firmwareFault
        ? 'Active firmware fault'
        : activeFault
          ? 'Fatal error latched'
          : 'Past faults only';

    appHeader.set(headerOwner, {
      title: connection.displayName,
      titleClass: 'truncate text-3xl font-semibold',
      accessory: connection.trackingMode === 'saved' ? locationAccessory : undefined,
      bottomBorder: view === 'detailed',
      subtitle: refloatCompatibility ? 'Unsupported Refloat' : deviceState.display,
      subtitleClass: deviceState.safetyStateActive
        ? 'truncate text-sm text-danger'
        : live
          ? 'text-sm capitalize text-success'
          : 'text-sm capitalize text-warning',
      menuLabel: 'Board actions',
      menuPresentation: 'overlay',
      // Connection prompts can disconnect the board on dismissal.
      blockEdgeBack:
        connection.state === 'selecting_controller' ||
        connectionIssueConfirmationOpen ||
        firmwareUnsupportedConfirmationOpen ||
        flywheelOverlayVisible(connection),
      menuWarning:
        connection.trackingMode === 'guest' ? 'Guest connection — live data will not be saved or tracked.' : undefined,
      menuNotice:
        connection.refloatSupport?.mode === 'limited'
          ? {
              title: 'Limited Refloat support',
              detail: [
                connection.trackingMode === 'guest'
                  ? 'Live readings are available.'
                  : 'Live readings and ride recording are available.',
                connection.refloatConfiguration?.writeBlockReason === 'unverifiedFirmware'
                  ? 'Configuration is read-only.'
                  : null,
                connection.refloatSupport.alertHistorySupported ? null : 'Live fault history is unavailable.',
              ]
                .filter(Boolean)
                .join(' '),
            }
          : undefined,
      menuUnavailable: flywheelOverlayVisible(connection),
      menu: [
        ...viewOptions
          .filter(
            (option) => option.type !== 'custom' || (connection.trackingMode === 'saved' && connection.savedDeviceId)
          )
          .map((option) => ({
            label: option.displayName,
            shortLabel: option.label,
            icon: option.icon,
            group: 'Dashboard',
            selected: view === option.type,
            disabled: !viewReady || viewPending,
            onactivate: async (closeMenu: () => void) => {
              closeMenu();
              await selectView(option.type);
            },
          })),
        {
          label: 'Live charts…',
          shortLabel: 'Live charts',
          icon: 'chart-no-axes-combined',
          group: 'Dashboard',
          onactivate: (closeMenu: () => void) => {
            closeMenu();
            liveChartsOpen = true;
          },
        },
        ...(connection.trackingMode === 'saved' && connection.activeSession
          ? [
              {
                label: 'Current ride',
                icon: 'clock' as const,
                group: 'Dashboard',
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  if (connection?.activeSession)
                    void goto(`#/sessions/${encodeURIComponent(connection.activeSession.sessionId)}?from=live`);
                },
              },
            ]
          : []),
        {
          label: 'Alert log…',
          shortLabel: 'Alert log',
          icon: 'bell',
          group: 'Ride history',
          ...preview,
          onactivate: (closeMenu: () => void) => {
            closeMenu();
            announcementHistoryOpen = true;
          },
        },
        ...(activeFault || hasFaultHistory(sample)
          ? [
              {
                label: 'Faults and errors…',
                shortLabel: 'Faults and errors',
                detail: faultDetail,
                icon: 'triangle-alert' as const,
                group: 'Board',
                appearance: activeFault ? ('warning' as const) : ('normal' as const),
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  faultHistoryOpen = true;
                },
              },
            ]
          : []),
        ...(connection.trackingMode === 'saved' && locationStatus !== 'authorized'
          ? [
              {
                label: 'Ride location…',
                shortLabel: 'Ride location',
                detail:
                  locationStatus === 'disabled'
                    ? 'Recording off'
                    : locationStatus === 'foregroundOnly'
                      ? 'Background access needed'
                      : locationStatus === 'unavailable' || locationStatus === 'restricted'
                        ? 'Recording unavailable'
                        : 'Location permission needed',
                icon: 'map-pin' as const,
                group: 'Board',
                appearance: 'warning' as const,
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  locationOpen = true;
                },
              },
            ]
          : []),
        ...lightingMenuActions(connection).map((action) => ({
          label: action.label,
          shortLabel: action.control === 'headlights' ? 'Headlight' : undefined,
          icon: action.control === 'leds' ? ('lightbulb' as const) : ('flashlight' as const),
          group: 'Lighting',
          checked: action.checked,
          disabled: action.disabled,
          pending: action.pending,
          onactivate: () => {
            if (action.disabled || action.checked === null) return;
            void backendState.setRefloatControl(action.control, !action.checked);
          },
        })),
        ...(connection.deviceKind === 'board'
          ? [
              {
                label: 'Calibrate speed…',
                shortLabel: 'Calibrate speed',
                icon: 'route' as const,
                group: 'Advanced',
                disabled: connection.state !== 'ready',
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  speedCalibrationOpen = true;
                },
              },
            ]
          : []),
        ...refloatMenuActions(connection).map((action) => ({
          label: action.label,
          shortLabel:
            action.control === 'package' && action.label === 'Disable Refloat…' ? 'Disable Refloat' : undefined,
          icon: action.control === 'flywheel' ? ('flywheel' as const) : ('power' as const),
          group: action.control === 'package' ? 'Refloat controls' : 'Advanced',
          appearance: action.control === 'package' && !action.enabled ? ('destructive' as const) : ('normal' as const),
          disabled: action.disabled,
          pending: action.pending,
          onactivate: (closeMenu: () => void) => activateRefloatAction(action, closeMenu),
        })),
        ...(connection.refloatControls?.remoteTilt
          ? [
              {
                label: 'Remote tilt…',
                shortLabel: 'Remote tilt',
                icon: 'remote-tilt' as const,
                group: 'Refloat controls',
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  remoteTiltBoard = connection.deviceId;
                },
              },
            ]
          : []),
        ...(canOpenRefloat(connection.refloatConfiguration, true)
          ? [
              {
                label: 'Tunes…',
                shortLabel: 'Tunes',
                detail: currentTune,
                icon: 'sliders-vertical' as const,
                group: 'Refloat settings',
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  refloatTunesOpen = true;
                },
              },
            ]
          : []),
        ...(connection.refloatConfiguration
          ? [
              {
                group: 'Refloat settings',
                icon: 'sliders-horizontal' as const,
                label: 'Refloat config',
                detail: connection.refloatConfiguration.availability === 'loading' ? 'Loading…' : undefined,
                disabled: !canOpenRefloat(connection.refloatConfiguration),
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  refloatConfigurationOpen = true;
                },
              },
            ]
          : []),
        ...(connection.savedDeviceId
          ? [
              {
                label: 'Board profile',
                detail: savedDevice && !savedDevice.profileComplete ? 'Setup needed' : undefined,
                icon: 'settings' as const,
                group: 'Board',
                appearance: savedDevice && !savedDevice.profileComplete ? ('warning' as const) : ('normal' as const),
                onactivate: (closeMenu: () => void) => openConfigure(closeMenu),
              },
            ]
          : []),
        ...(bmsMenuVisible(connection.bms)
          ? [
              {
                label: 'Battery management (BMS)',
                icon: 'battery' as const,
                group: 'Board',
                onactivate: (closeMenu: () => void) => {
                  closeMenu();
                  bmsOpen = true;
                },
              },
            ]
          : []),
        {
          label: 'Disconnect',
          detail: connection.activeSession ? 'Resume ride later' : undefined,
          icon: 'bluetooth-off',
          group: 'Connection',
          appearance: 'destructive' as const,
          disabled: backendState.busy,
          onactivate: (closeMenu: () => void) => requestDisconnect(closeMenu),
        },
        {
          label: 'Shut down controller',
          shortLabel: 'Shut down',
          icon: 'power',
          group: 'Connection',
          appearance: 'destructive' as const,
          disabled: backendState.busy || controllerShutdownDisabled(connection),
          onactivate: (closeMenu: () => void) => {
            closeMenu();
            confirmationError = null;
            shutdownConfirmationOpen = true;
          },
        },
        {
          label: 'Back to app',
          icon: 'arrow-left',
          group: 'App',
          onactivate: (closeMenu: () => void) => {
            closeMenu();
            void goto(connectionReturnHref);
          },
        },
      ],
    });
  });
  onDestroy(() => appHeader.clear(headerOwner));

  function requestDisconnect(closeMenu: () => void) {
    confirmationError = null;
    closeMenu();
    if (shouldConfirmDisconnect(sample?.rideState)) {
      disconnectConfirmationOpen = true;
      return;
    }
    void disconnect();
  }

  function activateRefloatAction(action: ReturnType<typeof refloatMenuActions>[number], closeMenu: () => void) {
    closeMenu();
    confirmationError = null;
    refloatConfirmation = refloatControlConfirmation(action.control, action.enabled);
    if (refloatConfirmation) return;
    void performRefloatControl(action.control, action.enabled);
  }

  async function performRefloatControl(control?: RefloatControl, enabled?: boolean) {
    const confirmed = refloatConfirmation;
    const selectedControl = control ?? confirmed?.control;
    const selectedEnabled = enabled ?? confirmed?.enabled;
    if (!selectedControl || selectedEnabled === undefined) return;
    confirmationError = null;
    if (!(await backendState.setRefloatControl(selectedControl, selectedEnabled))) {
      confirmationError = backendState.error ?? 'The Refloat control could not be changed. Please try again.';
      return;
    }
    refloatConfirmation = null;
    await tick();
    requestAnimationFrame(() => appHeader.focusMenu());
  }

  $effect(() => {
    if (!flywheelOverlayVisible(connection)) flywheelError = null;
  });

  async function disableFlywheelMode() {
    if (!connection || flywheelDisableUnavailable(connection)) return;
    flywheelError = null;
    if (!(await backendState.setRefloatControl('flywheel', false)))
      flywheelError = backendState.error ?? 'Flywheel mode could not be disabled. Please try again.';
  }

  async function cancelRefloatConfirmation() {
    refloatConfirmation = null;
    await tick();
    requestAnimationFrame(() => appHeader.focusMenu());
  }

  async function performControllerShutdown() {
    if (!connection || controllerShutdownDisabled(connection)) return;
    confirmationError = null;
    if (!(await backendState.shutdownController())) {
      confirmationError = backendState.error ?? 'The controller could not be shut down. Please try again.';
      return;
    }
    shutdownConfirmationOpen = false;
    await tick();
    if (backendState.snapshot?.activeConnection) appHeader.focusMenu();
  }

  async function cancelControllerShutdown() {
    shutdownConfirmationOpen = false;
    await tick();
    appHeader.focusMenu();
  }

  async function disconnect() {
    if (disconnecting) return;
    disconnecting = true;
    confirmationError = null;
    const completed = await backendState.disconnectDevice();
    disconnecting = false;
    if (!completed) {
      confirmationError = backendState.error ?? 'The board could not be disconnected. Please try again.';
      return;
    }
    disconnectConfirmationOpen = false;
    if (!backendState.snapshot?.activeConnection) await goto('#/', { replaceState: true });
  }

  async function cancelDisconnect() {
    disconnectConfirmationOpen = false;
    await tick();
    appHeader.focusMenu();
  }

  async function retryConnection() {
    const deviceId = connection?.deviceId;
    if (!deviceId) return;
    confirmationError = null;
    connectionIssueConfirmationOpen = false;
    lastConnectionIssueKey = null;
    if (!(await backendState.connectDevice(deviceId, connection?.trackingMode ?? 'saved'))) {
      confirmationError = backendState.error ?? 'The board could not be connected. Please try again.';
      connectionIssueConfirmationOpen = true;
    }
  }

  function continueWithUnsupportedFirmware() {
    firmwareUnsupportedConfirmationOpen = false;
  }

  async function cancelConnectionIssue() {
    await disconnect();
    if (!confirmationError) connectionIssueConfirmationOpen = false;
  }

  async function cancelUnsupportedFirmware() {
    await disconnect();
    if (!confirmationError) firmwareUnsupportedConfirmationOpen = false;
  }

  function openConfigure(closeMenu?: () => void) {
    closeMenu?.();
    if (connection?.savedDeviceId) configuration = { savedDeviceId: connection.savedDeviceId, batteryOnly: false };
  }

  function openBatteryConfigure(trigger: HTMLButtonElement) {
    if (connection?.savedDeviceId && !configuration) {
      configuration = { savedDeviceId: connection.savedDeviceId, batteryOnly: true, trigger };
    }
  }

  $effect(() => {
    if (configuration && (connection?.savedDeviceId !== configuration.savedDeviceId || !savedDevice)) {
      configuration = null;
    }
  });

  async function closeConfigure() {
    const closingConfiguration = configuration;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    await tick();
    if ((await editor?.flush()) === false) return;
    if (configuration !== closingConfiguration) return;
    configuration = null;
    await tick();
    if (closingConfiguration?.trigger?.isConnected) closingConfiguration.trigger.focus();
    else appHeader.focusMenu();
  }

  async function closeAnnouncementHistory() {
    announcementHistoryOpen = false;
    await tick();
    appHeader.focusMenu();
  }

  async function closeFaultHistory() {
    faultHistoryOpen = false;
    await tick();
    appHeader.focusMenu();
  }

  async function closeLiveCharts(keyboard: boolean) {
    liveChartsOpen = false;
    await tick();
    if (keyboard) appHeader.focusMenu();
  }

  async function closeBms() {
    bmsOpen = false;
    await tick();
    if (bmsTrigger?.isConnected) bmsTrigger.focus();
    else appHeader.focusMenu();
    bmsTrigger = undefined;
  }

  async function closeRefloatConfiguration() {
    if (!(await refloatConfiguration.flush())) return;
    refloatConfigurationOpen = false;
    const setupBoard = remoteTiltSetupBoard;
    remoteTiltSetupBoard = null;
    if (setupBoard && setupBoard === connection?.deviceId) {
      remoteTiltBoard = setupBoard;
      return;
    }
    await tick();
    appHeader.openMenu();
  }

  function openTunesFromWidget() {
    if (!tuneAvailable || refloatTunesOpen) return;
    tunesFromWidget = true;
    refloatTunesOpen = true;
  }

  async function closeRefloatTunes() {
    unverifiedTune = !tuneLibrary?.hasVerifiedCurrent();
    refloatTunesOpen = false;
    if (tunesFromWidget) {
      tunesFromWidget = false;
      return;
    }
    await tick();
    appHeader.openMenu();
  }
</script>

{#snippet locationAccessory()}
  <RideLocationControl
    bind:open={locationOpen}
    unavailable={flywheelOverlayVisible(connection)}
    onclose={() => appHeader.focusMenu()}
  />
{/snippet}

<section
  bind:this={dashboard}
  aria-labelledby="app-title"
  class="relative flex h-full min-h-0 flex-1 touch-pan-y flex-col gap-2"
>
  {#if dashboard && connection && viewReady && !viewPending && !flywheelOverlayVisible(connection) && !customView?.editing()}
    {#key connection.deviceId + view}
      <SwipeAction {dashboard} onactivate={() => appHeader.openMenu()} />
    {/key}
  {/if}
  {#if connection && !flywheelOverlayVisible(connection)}
    <LiveWarnings
      {connection}
      onconfigure={openBatteryConfigure}
      onfaulthistory={() => {
        appHeader.closeMenu();
        faultHistoryOpen = true;
      }}
      onenablerefloat={() => {
        const action = refloatMenuActions(connection).find(
          (action) => action.kind === 'control' && action.control === 'package' && action.enabled
        );
        if (action && !action.disabled) activateRefloatAction(action, () => {});
      }}
    />
  {/if}
  {#if connection}
    {#if connection.connectionWarning}
      <aside
        role="status"
        aria-label="Possible CAN ID conflict"
        class="shrink-0 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm"
      >
        <p class="font-semibold">Possible CAN ID conflict</p>
        <p>{connection.connectionWarning.message}</p>
      </aside>
    {/if}
    {#if !viewReady}
      <p role="status" class="text-muted">Loading board view…</p>
    {:else if view === 'normal'}
      <div use:motion.surface={'content'} class="h-full min-h-0 flex-1 overflow-hidden">
        <LiveView
          tuneLabel={currentTune}
          onTunes={tuneAvailable ? openTunesFromWidget : undefined}
          {activity}
          {nowMs}
          onconfigure={openBatteryConfigure}
          onbms={bmsMenuVisible(connection.bms)
            ? (trigger) => {
                bmsTrigger = trigger;
                bmsOpen = true;
              }
            : undefined}
        />
      </div>
    {:else if view === 'custom' && connection.savedDeviceId && connection.trackingMode === 'saved'}
      {#key connection.savedDeviceId}<CustomView
          {activity}
          bind:this={customView}
          tuneLabel={currentTune}
          onTunes={tuneAvailable ? openTunesFromWidget : undefined}
          {connection}
          {history}
          {nowMs}
        />{/key}
    {:else}
      <!-- Keep sticky section headers clear of overlay scrollbars. -->
      <div
        use:motion.surface={'content'}
        class="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-y-auto pe-2"
        style="--section-header-top: 0px"
      >
        <DetailedView
          cycling={activity === 'Charge cycling'}
          charging={charge.signals.charging}
          balancing={charge.signals.balancing}
          {nowMs}
          onconfigure={openBatteryConfigure}
        />
      </div>
    {/if}
  {:else}
    <p class="text-muted">Recovering active connection…</p>
  {/if}
  {#if viewError}<p role="alert" class="shrink-0 text-warning">{viewError}</p>{/if}
  {#if backendState.error}<p role="alert" class="shrink-0 text-warning">{backendState.error}</p>{/if}
</section>

{#if connection}
  {#if refloatCompatibility}
    <RefloatCompatibilityDialog
      open={connectionIssueConfirmationOpen}
      boardName={connection.displayName}
      compatibility={refloatCompatibility}
      busy={backendState.busy}
      error={confirmationError}
      onretry={retryConnection}
      onexit={cancelConnectionIssue}
    />
  {:else}
    <ConfirmDialog
      open={connectionIssueConfirmationOpen}
      titleId="connection-issue-confirmation-title"
      title="Connection issue"
      description={connection?.connectionIssue?.message ?? 'An unknown connection issue occurred.'}
      confirmLabel="Retry"
      appearance="warning"
      busy={backendState.busy}
      error={confirmationError}
      onconfirm={retryConnection}
      oncancel={cancelConnectionIssue}
    />
  {/if}

  <ConfirmDialog
    open={firmwareUnsupportedConfirmationOpen}
    titleId="firmware-unsupported-confirmation-title"
    title="Firmware unsupported"
    description="Firmware {connection.firmware?.vescVersion} / {connection.firmware
      ?.packageVersion} is not supported. Live values may be incomplete."
    confirmLabel="Continue"
    appearance="warning"
    busy={backendState.busy}
    error={confirmationError}
    onconfirm={continueWithUnsupportedFirmware}
    oncancel={cancelUnsupportedFirmware}
  />
{/if}

{#if bmsOpen && connection}
  <FullScreenOverlay title="Battery management system" titleId="bms-overlay-title" closeLabel="Done" onclose={closeBms}>
    <BmsView
      highCell={connection.state === 'ready' ? connection.bmsHighCell : null}
      bms={connection.bms}
      units={backendState.settings?.unitPreferences.temperature ?? 'metric'}
    >
      {#snippet footer()}
        {#if connection?.bms.status === 'unsupported'}
          <Diagnostics />
        {:else if connection?.bms.connection}
          <aside class="flex items-start gap-3 rounded-lg border border-outline bg-elevated p-3">
            <Icon name="info" class="mt-0.5 size-4 shrink-0 text-muted" />
            <div>
              <h3 class="font-medium">BMS configuration</h3>
              <p class="mt-0.5 text-muted">Connect directly to the BMS over Bluetooth to edit its settings.</p>
            </div>
          </aside>
        {/if}
      {/snippet}
    </BmsView>
  </FullScreenOverlay>
{/if}

{#if refloatConfigurationOpen && connection?.refloatConfiguration}
  <FullScreenOverlay
    title="Configure Refloat"
    titleId="refloat-configuration-title"
    closeLabel="Done"
    fixedContent
    headerShadow
    onclose={closeRefloatConfiguration}
  >
    <RefloatConfigurationEditor
      controller={refloatConfiguration}
      remoteTiltSetup={remoteTiltSetupBoard === connection.deviceId}
    />
  </FullScreenOverlay>
{/if}

{#if speedCalibrationOpen && connection?.deviceKind === 'board'}
  <FullScreenOverlay
    title="Calibrate speed"
    titleId="speed-calibration-title"
    closeLabel={['collecting', 'refining'].includes(backendState.snapshot?.speedCalibration.status ?? '')
      ? 'Close'
      : 'Done'}
    onclose={() => {
      speedCalibrationOpen = false;
    }}
  >
    <SpeedCalibration />
  </FullScreenOverlay>
{/if}

{#if refloatTunesOpen && connection?.refloatConfiguration}
  <FullScreenOverlay title="Tunes" titleId="refloat-tunes-title" closeLabel="Done" onclose={closeRefloatTunes}>
    <RefloatTunes bind:this={tuneLibrary} {connection} />
  </FullScreenOverlay>
{/if}

{#if remoteTiltBoard && connection?.deviceId === remoteTiltBoard}
  <RemoteTilt
    availability={remoteTiltAvailability}
    angle={connection.state === 'ready' ? (connection.latestSample?.remoteSetpointDeg ?? null) : null}
    reverseDirection={backendState.settings?.remoteTiltDirectionReversed ?? false}
    onsaveDirection={(remoteTiltDirectionReversed) =>
      backendState.updateSessionSettings({ remoteTiltDirectionReversed })}
    oninput={(request) => backendState.requestRemoteTilt(request)}
    onconfigure={canOpenRefloat(connection.refloatConfiguration)
      ? () => {
          remoteTiltSetupBoard = connection.deviceId;
          remoteTiltBoard = null;
          refloatConfigurationOpen = true;
        }
      : undefined}
    onclose={async () => {
      remoteTiltBoard = null;
      await tick();
      appHeader.focusMenu();
    }}
  />
{/if}

<ConfirmDialog
  open={disconnectConfirmationOpen}
  titleId="disconnect-confirmation-title"
  title="Disconnect board?"
  description={connection?.trackingMode === 'saved'
    ? 'The board is not idle. This will disconnect the board. Your saved ride will remain available to resume.'
    : 'The board is not idle. This will disconnect the board.'}
  confirmLabel="Disconnect"
  appearance="destructive"
  busy={disconnecting}
  error={confirmationError}
  onconfirm={disconnect}
  oncancel={cancelDisconnect}
/>

<ConfirmDialog
  open={refloatConfirmation !== null}
  titleId="refloat-control-confirmation-title"
  title={refloatConfirmation?.title ?? 'Confirm Refloat control'}
  description={refloatConfirmation?.description ?? ''}
  confirmLabel={refloatConfirmation?.confirmLabel ?? 'Confirm'}
  appearance="warning"
  busy={backendState.busy}
  error={confirmationError}
  onconfirm={() => performRefloatControl()}
  oncancel={cancelRefloatConfirmation}
/>

<ConfirmDialog
  open={shutdownConfirmationOpen}
  titleId="controller-shutdown-confirmation-title"
  title={controllerShutdownConfirmation.title}
  description={controllerShutdownConfirmation.description}
  confirmLabel={controllerShutdownConfirmation.confirmLabel}
  appearance="destructive"
  busy={backendState.busy || connection?.controllerActions.pendingAction === 'shutdown'}
  error={confirmationError}
  onconfirm={performControllerShutdown}
  oncancel={cancelControllerShutdown}
/>

<!-- Keep the editor target alive while its overlay fades out. -->
{#each configuration ? [configuration] : [] as target (target.savedDeviceId)}
  <FullScreenOverlay
    title={target.batteryOnly ? 'Battery configuration' : 'Board configuration'}
    titleId="configure-overlay-title"
    onclose={closeConfigure}
  >
    <BoardEditor
      bind:this={editor}
      savedDeviceId={target.savedDeviceId}
      batteryOnly={target.batteryOnly}
      embedded
      onclose={closeConfigure}
    />
  </FullScreenOverlay>
{/each}

{#if connection?.state === 'selecting_controller'}
  <ControllerSelection {connection} ondisconnect={disconnect} />
{/if}

{#if flywheelOverlayVisible(connection)}
  <FlywheelModeOverlay
    busy={backendState.busy || connection?.refloatControls?.pendingAction === 'flywheel'}
    disabled={flywheelDisableUnavailable(connection)}
    error={flywheelError}
    ondisable={disableFlywheelMode}
  />
{/if}

{#if liveChartsOpen && !flywheelOverlayVisible(connection)}
  <LiveCharts {history} onclose={closeLiveCharts} />
{/if}

{#if announcementHistoryOpen && connection && !flywheelOverlayVisible(connection)}
  {#key connection.activeSession?.sessionId ?? connection.deviceId}
    <AnnouncementHistory log={alertLog} onclose={closeAnnouncementHistory} />
  {/key}
{/if}

{#if faultHistoryOpen && !flywheelOverlayVisible(connection)}
  <FaultHistory onclose={closeFaultHistory} />
{/if}
