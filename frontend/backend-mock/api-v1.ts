import { defaultUnitPreferences, emptySpeedCalibration, measurementKinds } from '../src/lib/backend/contract.ts';
import type { SessionExportProgress } from '../src/lib/backend/contract.ts';
import { type ConnectionContextEvent, type RecordedTune, MAX_RECORDED_TUNES } from '../src/lib/backend/contract.ts';
import { MockDiagnostics } from './diagnostics.ts';
import { supportsRidingTuneApply, sameRefloatTuneIdentity } from './refloat-tune-policy.ts';
import { tunePackageVersion } from '../src/lib/backend/refloat-tune-version.ts';
import { validBoardAppearance } from '../src/lib/backend/board-appearance.ts';
import { validRefloatEditorDraft } from '../src/lib/backend/refloat-editor-draft.ts';
import type { RefloatEditorDraft } from '../src/lib/backend/contract.ts';
import { validUiCheckpoint } from '../src/lib/backend/ui-checkpoint.ts';
import type { UiCheckpoint } from '../src/lib/backend/contract.ts';
import { permissionInventory, locationSummary } from './permissions.ts';
import { batteryPresets, batteryPresetCatalogVersion, applyBatteryPatch } from './battery-presets.ts';
import { batteryCellProfiles, emptyEstimate, highCell, MockBattery } from './battery.ts';
import { validCustomDashboard } from '../src/lib/backend/custom-dashboard.ts';
import { bmsConfigurationFixtures } from '../../conformance/fixture/bms-configuration.ts';
import {
  defaultAnnouncements,
  recordingSettings,
  defaultAccent,
  isAccentPreference,
  announcementTemperatureRanges,
  defaultBoardAppearance,
  defaultLiveWidgetSlots,
  liveWidgetFields,
  MAX_MESSAGE_BYTES,
  MAX_REFLOAT_CONFIGURATION_CURSOR_BYTES,
  MAX_REFLOAT_CONFIGURATION_JSON_BYTES,
  MAX_REFLOAT_TUNE_DESCRIPTION_BYTES,
  MAX_REFLOAT_TUNE_CURSOR_BYTES,
  MAX_REFLOAT_TUNE_LIST_PAGE,
  MAX_REFLOAT_TUNE_NAME_BYTES,
  MAX_SESSION_LIST_CURSOR_BYTES,
  MAX_SESSION_LIST_PAGE,
  MAX_SESSION_RIDE_TIME_INTERVALS,
  type AppState,
  type DiscoveredDevice,
  type ActiveConnection,
  type LiveSample,
  type LiveWidgetSlots,
  type BoardHistorySummary,
  type BackendError,
  type BackendMethod,
  type BmsCandidate,
  type BmsSnapshot,
  type BmsState,
  type SavedDevice,
  type ConnectionIssueCode,
  type ControllerCandidate,
  type Request,
  type RefloatControl,
  type RefloatControls,
  type RemoteTiltAvailability,
  type RefloatConfigurationField,
  type RefloatConfigurationIdentity,
  type RefloatConfigurationValue,
  type RefloatConfigurationWriteBlockReason,
  type RefloatTune,
  type RefloatPendingAction,
  type Response,
  type SessionMetadata,
  type SessionFieldDescriptor,
  type SessionRecordingBreak,
  type SessionInterruptionReason,
  type SessionRideMarker,
  type SessionListPage,
  type SessionOperationState,
  type SessionPrunePreview,
  type SessionPublishedSnapshot,
  type SessionSummary,
  type StateChanged,
} from '../src/lib/backend/contract.ts';

const refloatIdentity: RefloatConfigurationIdentity = {
  packageName: 'refloat',
  packageVersion: '1.3.0',
  schemaFingerprint: '62681208dc609eb19420c89df65105f018499aa9f5741f295f00d62ea5a1bceb',
  wireSignature: 421_162_011,
};

const refloatFields: RefloatConfigurationField[] = [
  {
    name: 'tiltback_duty',
    label: 'Duty Tiltback',
    type: 'double',
    defaultValue: { type: 'double', value: 0.8 },
    minimum: 0,
    maximum: 1,
    step: 0.01,
    precision: 2,
    editorScale: 1,
    wireMinimum: -32.768,
    wireMaximum: 32.767,
    editAsPercentage: true,
    suffix: '',
    choices: [],
    description: 'Duty-cycle threshold.',
    heading: 'Duty Pushback',
    tunable: false,
  },
  {
    name: 'leds.on',
    label: 'LEDs On',
    type: 'boolean',
    defaultValue: { type: 'boolean', value: true },
    minimum: null,
    maximum: null,
    step: null,
    precision: null,
    editorScale: 1,
    wireMinimum: null,
    wireMaximum: null,
    editAsPercentage: false,
    suffix: '',
    choices: [],
    description: 'Persistent startup default.',
    heading: 'Lights',
    tunable: true,
  },
  {
    name: 'leds.headlights_on',
    label: 'Headlights On',
    type: 'boolean',
    defaultValue: { type: 'boolean', value: true },
    minimum: null,
    maximum: null,
    step: null,
    precision: null,
    editorScale: 1,
    wireMinimum: null,
    wireMaximum: null,
    editAsPercentage: false,
    suffix: '',
    choices: [],
    description: 'Persistent startup default.',
    heading: 'Headlights',
    tunable: true,
  },
  {
    name: 'meta.is_default',
    label: 'Default Marker',
    type: 'boolean',
    defaultValue: { type: 'boolean', value: true },
    minimum: null,
    maximum: null,
    step: null,
    precision: null,
    editorScale: 1,
    wireMinimum: null,
    wireMaximum: null,
    editAsPercentage: false,
    suffix: '',
    choices: [],
    description: '',
    heading: null,
    tunable: false,
  },
];

const remoteTiltFieldDefaults = {
  heading: 'Remote',
  editorScale: 1,
  editAsPercentage: false,
  choices: [],
  tunable: false,
};

const remoteTiltFields: RefloatConfigurationField[] = [
  {
    ...remoteTiltFieldDefaults,
    name: 'inputtilt_remote_type',
    label: 'Remote Type',
    type: 'enum',
    defaultValue: { type: 'integer', value: 0 },
    minimum: null,
    maximum: null,
    step: null,
    precision: null,
    wireMinimum: null,
    wireMaximum: null,
    suffix: '',
    choices: ['None', 'UART', 'PPM'],
    description: 'Input source for Remote Tiltback.',
  },
  {
    ...remoteTiltFieldDefaults,
    name: 'inputtilt_angle_limit',
    label: 'Tiltback Angle Limit',
    type: 'double',
    defaultValue: { type: 'double', value: 10 },
    minimum: 0,
    maximum: 90,
    step: 1,
    precision: 1,
    wireMinimum: -327.68,
    wireMaximum: 327.67,
    suffix: ' °',
    description: 'Maximum tilt angle at full remote input.',
  },
  {
    ...remoteTiltFieldDefaults,
    name: 'remote.max_move_speed',
    label: 'Maximum Move Speed',
    type: 'integer',
    defaultValue: { type: 'integer', value: 0 },
    minimum: 0,
    maximum: 10,
    step: 1,
    precision: 0,
    wireMinimum: 0,
    wireMaximum: 255,
    suffix: ' km/h',
    description: 'Maximum motor-driven speed at full remote input.',
  },
];

const readyRefloatControls = (overrides: Partial<RefloatControls> = {}): RefloatControls => ({
  status: 'ready',
  writable: true,
  packageEnabled: true,
  flywheelEnabled: false,
  lightingAvailable: true,
  lightingWritable: true,
  ledsEnabled: true,
  headlightsEnabled: true,
  fatalErrorClearAvailable: true,
  imuTimeoutAvailable: false,
  fatalErrorLatched: false,
  fatalErrorActive: false,
  fatalErrorClearable: false,
  pendingAction: null,
  ...overrides,
});

const limitedRefloatControls = (active: ActiveConnection, configurationSafety: boolean) =>
  readyRefloatControls({
    writable: false,
    packageEnabled: null,
    flywheelEnabled: active.latestSample?.packageMode === 'normal' ? false : null,
    lightingWritable: active.firmware?.accessMode === 'readWrite' && active.latestSample?.packageMode === 'normal',
    fatalErrorClearAvailable: false,
    imuTimeoutAvailable: configurationSafety,
    fatalErrorLatched: null,
    fatalErrorActive: null,
    fatalErrorClearable: null,
  });

const discoveredBoard = {
  deviceId: 'mock-board',
  name: 'Float View Test VESC',
  state: 'discovered' as const,
  rssi: -48,
  lastSeenAt: '2026-01-01T00:00:00Z',
  savedDeviceId: 'saved-board' as string | null,
};
const discoveredBms = { ...discoveredBoard, deviceId: 'mock-bms', name: 'VBMS32' };
const mockBmsHistoryId = 'bms-v1-mock';

const savedBoard = {
  appearance: { ...defaultBoardAppearance },
  savedDeviceId: 'saved-board',
  deviceHistoryId: 'history-board',
  revision: 0,
  displayName: 'Float View Test VESC',
  customDisplayName: null,
  advertisedName: 'Float View Test VESC',
  bluetoothIdentifier: 'AA:BB:CC:DD:EE:FF',
  lastSeenAt: '2026-01-01T00:00:00Z',
  lastConnectedAt: null,
  profileComplete: false,
  summary: {
    sessionCount: 2,
    totalRidingElapsedMs: 100_000,
    totalDistanceM: 600,
    mostRecentSessionAt: '2026-01-01T00:02:00Z',
    totalStorageBytes: 8192 + 1200 * 256,
  } satisfies BoardHistorySummary,
};

const defaultCadence = {
  expectedPersistenceMs: recordingSettings.idlePersistIntervalMs.default,
  ridingPersistenceMs: recordingSettings.ridingPersistIntervalMs.default,
};

const session: SessionSummary = {
  sessionId: 'session-1',
  deviceHistoryId: 'history-board',
  displayName: 'Float View Test VESC',
  startedAt: '2026-01-01T00:00:00Z',
  endedAt: '2026-01-01T00:01:00Z',
  state: 'completed',
  integrity: 'complete',
  sampleCount: 600,
  eventCount: 2,
  ridingElapsedMs: 50_000,
  totalElapsedMs: 60_000,
  distanceM: 300,
  maxSpeedMps: 8,
  maxDutyCycle: 0.8,
};

const secondSession: SessionSummary = {
  ...session,
  sessionId: 'session-2',
  startedAt: '2026-01-01T00:02:00Z',
  endedAt: '2026-01-01T00:03:00Z',
};

// Only the first seeded session has an attached BMS. Its second row has no reading.
const bmsReading = {
  bmsObservationAgeMs: 24,
  bmsTotalVoltageV: 60.03,
  bmsChargeVoltageV: 63,
  bmsInputCurrentA: -4.9,
  bmsInputIcCurrentA: -4.88,
  bmsCircuitryTempC: 38,
  bmsHighestCellTempC: 33,
  bmsSessionAmpHoursAh: -1.25,
  bmsSessionWattHoursWh: -75.25,
  bmsLifetimeChargeAmpHoursAh: 110.75,
  bmsLifetimeChargeWattHoursWh: 6542.5,
  bmsLifetimeDischargeAmpHoursAh: 109.5,
  bmsLifetimeDischargeWattHoursWh: 6467.25,
  bmsStateOfCharge: 0.81,
  bmsStateOfHealth: 1,
  bmsCharging: 1,
  bmsChargeOvercurrent: 0,
  bmsMinCellVoltageV: 4,
  bmsMaxCellVoltageV: 4.03,
  bmsCellVoltageSpreadV: 0.03,
  bmsBalancingCount: 1,
  bmsBalancingMask: 1,
  ...Object.fromEntries(
    Array.from({ length: 15 }, (_, i) => [`bmsCell${String(i + 1).padStart(2, '0')}V`, i === 0 ? 4.03 : 4])
  ),
};

export function mockSessionField(name: string): SessionFieldDescriptor {
  const extension =
    ['motorLoad', 'batteryLoad', 'estimatedBatteryLevel'].includes(name) ||
    (Object.hasOwn(bmsReading, name) && name !== 'bmsCircuitryTempC' && name !== 'bmsHighestCellTempC');
  return { name, source: extension ? 'extension' : 'stable' };
}

export function firstSeriesValues(sessionId: string) {
  return detailedSeriesValues({
    packVoltageV: 60,
    speedKph: 0,
    ...(sessionId === session.sessionId ? bmsReading : {}),
  });
}

interface MockPrune {
  resolution: number;
  stored: number;
  revision: number;
}

function sessionMetadata(summary: SessionSummary, pruned?: MockPrune): SessionMetadata {
  const storedSampleCount = pruned?.stored ?? summary.sampleCount;
  const hasLocation = summary.sessionId === 'session-1';
  return {
    summary,
    tuneCount: 0,
    connectionContextCount: 0,
    markerCount: 0,
    recordingBreaks: [],
    fields: summary.sampleCount > 0 ? Object.keys(firstSeriesValues(summary.sessionId)).map(mockSessionField) : [],
    eventCount: summary.eventCount,
    recordedSampleCount: summary.sampleCount,
    storedSampleCount,
    prune: {
      targetResolutionSeconds: pruned?.resolution ?? null,
      recordedSampleCount: summary.sampleCount,
      storedSampleCount,
      policy: null,
    },
    snapshot: {
      historyRevision: pruned?.revision ?? 0,
      committedSampleSequence: Math.max(0, summary.sampleCount - 1),
      committedEventSequence: Math.max(0, summary.eventCount - 1),
      committedElapsedMs: summary.totalElapsedMs,
      committedLocationSequence: hasLocation ? 3 : 0,
      committedLocationElapsedMs: hasLocation ? 50_000 : 0,
    },
    location: hasLocation
      ? { available: true, count: 3, lastSequence: 3, lastElapsedMs: 50_000, status: 'available' }
      : { available: false, count: 0, lastSequence: 0, lastElapsedMs: 0, status: 'disabled' },
  };
}

export function detailedSeriesValues(overrides: Record<string, number>): Record<string, number | null> {
  return {
    speedKph: 18,
    erpm: 2_900,
    pitchDeg: 1.4,
    balancePitchDeg: 1.1,
    rollDeg: 0.6,
    packVoltageV: 58.4,
    motorLoad: 0.174,
    batteryLoad: 0.168,
    dutyCycle: 0.42,
    motorCurrentA: 18.6,
    directionalMotorCurrentA: 17.9,
    filteredMotorCurrentA: 17.4,
    batteryCurrentA: 8.4,
    requestedBalanceCurrentA: 20.2,
    boosterCurrentA: 1.2,
    fieldWeakeningCurrentA: 0,
    controllerTempC: 38.2,
    motorTempC: 41.7,
    footpadAdc1V: 2.8,
    footpadAdc2V: 2.75,
    remoteInput: 0,
    setpointDeg: 1,
    atrSetpointDeg: 0.4,
    brakeTiltSetpointDeg: 0,
    torqueTiltSetpointDeg: 0.6,
    turnTiltSetpointDeg: 0,
    remoteSetpointDeg: 0,
    atrAccelerationDifferenceErpmPerSecond: 180,
    atrSpeedBoost: 0.05,
    distanceM: 0,
    odometerM: 12_345,
    ampHoursDrawnAh: 18.4,
    ampHoursChargedAh: 2.7,
    wattHoursDrawnWh: 812,
    wattHoursChargedWh: 119,
    batteryLevel: 0.68,
    estimatedBatteryLevel: 0.61,
    chargingCurrentA: 0,
    chargingVoltageV: 0,
    ...overrides,
  };
}

export class MockBackend {
  private standaloneBms?: BmsSnapshot;
  private bmsSettings = structuredClone(bmsConfigurationFixtures['6.06'].currentValues);
  private bmsSettingsRevision = 1;
  private readonly deferRefloatSchema: boolean;
  private readonly remoteTiltEnabled: boolean;
  private readonly configurationFields: RefloatConfigurationField[];
  private readonly refloatDefaultValues: Record<string, RefloatConfigurationValue>;
  private remoteTiltBlocked: Exclude<RemoteTiltAvailability, 'ready'> | null = null;
  private remoteTilt: { id: string; owner: number; input: number; expires: number } | null = null;
  private exportProgress: SessionExportProgress | null = null;
  beginBoardExportProgress(operationId: string, savedDeviceId: string): boolean {
    const sessions = savedDeviceId === 'app' ? this.appSessionIds() : this.boardExportSessions(savedDeviceId);
    if (
      !sessions ||
      !/^[a-zA-Z0-9-]{1,128}$/.test(operationId) ||
      this.exportProgress?.operationId === operationId ||
      ['exporting', 'cancelling'].includes(this.exportProgress?.phase ?? '')
    )
      return false;
    this.exportProgress = {
      operationId,
      phase: 'exporting',
      completedSessions: 0,
      totalSessions: sessions.length,
      error: null,
    };
    return true;
  }
  advanceBoardExport(operationId: string, completed: number): boolean {
    const progress = this.exportProgress;
    if (!progress || progress.operationId !== operationId || progress.phase === 'cancelled') return false;
    progress.completedSessions = completed;
    if (completed === progress.totalSessions) progress.phase = 'ready';
    return true;
  }

  private readonly diagnostics = new MockDiagnostics();
  private refloatDrafts = new Map<string, RefloatEditorDraft>();
  private uiCheckpoint: UiCheckpoint | null = null;
  private tuneHistory = new Map<string, RecordedTune[]>();
  tuneRows(sessionId: string) {
    return structuredClone(this.tuneHistory.get(sessionId) ?? []);
  }
  private captureTune(active: ActiveConnection) {
    const session = active.activeSession;
    if (!session || active.trackingMode !== 'saved' || !active.refloatConfiguration?.currentLoaded) return;
    const rows = this.tuneHistory.get(session.sessionId) ?? [];
    if (rows.length >= MAX_RECORDED_TUNES) return;
    const settings = this.configurationFields
      .filter((f) => f.tunable)
      .map((f) => {
        const value = this.refloatCurrentValues[f.name]!.value;
        return {
          name: f.name,
          label: f.label,
          value,
          choice: f.type === 'enum' && typeof value === 'number' ? (f.choices[value] ?? null) : null,
          scale: f.editAsPercentage
            ? 100 / Math.max(Math.abs(f.minimum ?? 0), Math.abs(f.maximum ?? 0))
            : f.editorScale,
          precision: f.editAsPercentage ? 0 : f.precision,
          suffix: f.editAsPercentage ? '%' : f.suffix.trim(),
        };
      });
    if (!settings.length || JSON.stringify(settings) === JSON.stringify(rows.at(-1)?.settings)) return;
    rows.push({ sequence: session.eventCount++, elapsedMs: session.totalElapsedMs, settings });
    this.tuneHistory.set(session.sessionId, rows);
  }
  private connectionContexts = new Map<string, ConnectionContextEvent[]>();
  private recordingBreaks = new Map<string, SessionRecordingBreak[]>();
  private sessionCadence = new Map<string, typeof defaultCadence>();
  private ridingIntervals = new Map<string, [number, number][]>();
  private interruptionReasons = new Map<string, SessionInterruptionReason>();
  contextRows(sessionId: string) {
    return structuredClone(this.connectionContexts.get(sessionId) ?? []);
  }

  rideTimeIntervals(sessionId: string, snapshot: SessionPublishedSnapshot): [number, number][] {
    const summary = this.findSession({ sessionId });
    if (
      !summary ||
      snapshot.committedSampleSequence > sessionMetadata(summary).snapshot.committedSampleSequence ||
      snapshot.committedElapsedMs > summary.totalElapsedMs
    ) {
      throw new Error('Unknown riding clock snapshot');
    }
    const { ridingElapsedMs, totalElapsedMs } = summary;
    const intervals =
      this.ridingIntervals.get(sessionId) ??
      (ridingElapsedMs > 0 ? [[totalElapsedMs - ridingElapsedMs, totalElapsedMs] as [number, number]] : []);
    const visible: [number, number][] = intervals
      .filter(([start]) => start < snapshot.committedElapsedMs)
      .map(([start, end]) => [start, Math.min(end, snapshot.committedElapsedMs)]);
    if (visible.length > MAX_SESSION_RIDE_TIME_INTERVALS) throw new Error('Too many riding intervals');
    return visible;
  }
  private captureConnectionContext(active: ActiveConnection, resumed: boolean) {
    const session = active?.activeSession;
    if (!active || !session || active.trackingMode !== 'saved' || !active.firmware || !active.controllerConnection)
      return;
    const rows = this.connectionContexts.get(session.sessionId) ?? [];
    if (resumed && rows.length) {
      const breaks = this.recordingBreaks.get(session.sessionId) ?? [];
      if (breaks.length >= 1000) throw new Error('Recording break capacity reached');
      const start = session.totalElapsedMs;
      const end = Math.max(start + 1, Date.now() - Date.parse(session.startedAt));
      breaks.push([start, end, this.interruptionReasons.get(session.sessionId) ?? 'unknown']);
      this.interruptionReasons.delete(session.sessionId);
      this.recordingBreaks.set(session.sessionId, breaks);
      session.totalElapsedMs = end;
      session.sampleCount++;
      session.eventCount++;
    }
    if (rows.length >= 1000) throw new Error('Connection history capacity reached');
    const [major = 0, minor = 0] = active.firmware.vescVersion.split('.').map(Number);
    const transport = active.transportFirmware;
    const [peerMajor = 0, peerMinor = 0] = (transport?.vescVersion ?? active.firmware.vescVersion)
      .split('.')
      .map(Number);
    rows.push({
      sequence: session.eventCount++,
      elapsedMs: session.totalElapsedMs,
      observedAtMs: Date.now(),
      context: {
        version: 1,
        refloatVersion: active.firmware.packageVersion,
        controller: {
          major,
          minor,
          testVersion: 0,
          hardwareName: active.firmware.hardwareName ?? null,
          firmwareName: null,
        },
        transport: {
          major: peerMajor,
          minor: peerMinor,
          testVersion: transport?.testVersion ?? 0,
          hardwareName: transport?.hardwareName ?? null,
          firmwareName: transport?.firmwareName ?? null,
        },
        connection: structuredClone(active.controllerConnection),
      },
    });
    this.connectionContexts.set(session.sessionId, rows);
  }
  private rideMarkers = new Map<string, SessionRideMarker[]>();
  markerRows(sessionId: string) {
    return structuredClone(this.rideMarkers.get(sessionId) ?? []);
  }

  private readonly publish: (event: StateChanged) => void;
  private readonly battery = new MockBattery();
  readonly profiles = new Map([
    [
      savedBoard.savedDeviceId,
      {
        savedDeviceId: savedBoard.savedDeviceId,
        revision: 0,
        values: { preferredBmsCanId: null } as Record<string, unknown>,
        missingFields: ['seriesCount', 'parallelCount', 'motor'],
      },
    ],
  ]);
  private nextSession = 3;
  private sessionCatalog: SessionSummary[] = [secondSession, session];
  private activeSessionId?: string;
  // A single saved ride owns these observations across pauses and reconnects.
  private observedRiding = false;
  private recordedFault = false;
  private pendingCandidates: ControllerCandidate[] = [];
  private advertising = true;
  private foreground = true;
  private autoConnect: 'waiting' | 'closed' | number = 'waiting';
  private autoConnectTimer?: ReturnType<typeof setTimeout>;
  private discoveryExpiryTimer?: ReturnType<typeof setTimeout>;
  private rideExpiryTimer?: ReturnType<typeof setTimeout>;
  private calibrationWritable = true;
  private calibrationDeadline: number | null = null;
  private refloatTimeoutOnce = false;
  private limitedFixtureVersion: string | null = null;
  private limitedFixtureAccess: 'read' | 'edit' | 'tune' = 'read';
  private get limitedFixtureWritable() {
    return this.limitedFixtureAccess !== 'read';
  }
  private shutdownOutcome: 'no-op' | 'disconnect' = 'no-op';
  private refloatGeneration = 0;
  private refloatCurrentRevision = 1;
  private refloatCurrentValues: Record<string, RefloatConfigurationValue>;
  private nextTune = 1;
  private readonly tunes = new Map<string, RefloatTune>();
  private state: AppState = {
    speedCalibration: { ...emptySpeedCalibration, currentDiameterMm: 280 },
    latestAnnouncementId: null,
    announcementAudio: { status: 'ready', reason: null, loweringControl: 'adjustable', voiceSettingsAvailable: false },
    revision: 0,
    bluetooth: {
      radio: 'powered_on',
      scanPermission: 'granted',
      connectPermission: 'granted',
      scanning: false,
    },
    discoveredDevices: [],
    savedDevices: [savedBoard],
    activeConnection: null,
    pausedRide: null,
    sessionCatalogRevision: 0,
    batteryCellProfiles,
    batteryPresets,
    batteryPresetCatalogVersion,
    settings: {
      announcements: { ...defaultAnnouncements },
      revision: 0,
      idleProbeIntervalMs: recordingSettings.idleProbeIntervalMs.default,
      idlePersistIntervalMs: recordingSettings.idlePersistIntervalMs.default,
      ridingPersistIntervalMs: recordingSettings.ridingPersistIntervalMs.default,
      postRideTailMs: recordingSettings.postRideTailMs.default,
      reconnectDurationMs: recordingSettings.reconnectDurationMs.default,
      rideResumeWindowMinutes: recordingSettings.rideResumeWindowMinutes.default,
      minimumSessionDistance: recordingSettings.minimumSessionDistance.default,
      themePreference: 'system',
      accentPreference: defaultAccent,
      remoteTiltDirectionReversed: false,
      unitPreferences: { ...defaultUnitPreferences },
      sessionDisplayOptions: { bothFootpadsOff: false, oneFootpadOff: false },
      liveWidgetSlots: [...defaultLiveWidgetSlots],
      historyGapThresholdSeconds: recordingSettings.historyGapThresholdSeconds.default,
      locationRecordingEnabled: false,
      autoConnectSavedDeviceId: null,
      safetyDisclaimerAccepted: false,
      includeGpsLocationWhenExporting: false,
    },
    permissions: permissionInventory('ios'),
    location: {
      status: 'disabled',
      permissionAction: 'requestPermission',
      backgroundCapture: 'unavailable',
      reason: null,
    },
    sessionOperation: null,
  };

  private operation?: SessionOperationState;
  private pruneMembers = new Map<SessionSummary, number>();
  private pruned = new WeakMap<SessionSummary, MockPrune>();
  private operationTimer?: ReturnType<typeof setTimeout>;
  private heldPrunePhase?: 'running' | 'reclaiming';

  constructor(
    publish: (event: StateChanged) => void = () => {},
    options: {
      safetyDisclaimerAccepted?: boolean;
      autoConnectSavedDeviceId?: string | null;
      advertising?: boolean;
      initialRefloatTunes?: RefloatTune[];
      deferRefloatSchema?: boolean;
      remoteTiltPreview?: boolean;
    } = {}
  ) {
    this.publish = publish;
    this.deferRefloatSchema = !!options.deferRefloatSchema;
    this.remoteTiltEnabled = options.remoteTiltPreview === true;
    this.configurationFields = this.remoteTiltEnabled ? [...refloatFields, ...remoteTiltFields] : refloatFields;
    this.refloatDefaultValues = Object.fromEntries(
      this.configurationFields.map((field) => [field.name, field.defaultValue])
    );
    this.refloatCurrentValues = {
      ...this.refloatDefaultValues,
      'meta.is_default': { type: 'boolean', value: false },
    };
    if (this.remoteTiltEnabled) {
      this.refloatCurrentValues.inputtilt_remote_type = { type: 'integer', value: 1 };
      this.refloatCurrentValues.inputtilt_angle_limit = { type: 'double', value: 4 };
    }
    for (const tune of (options.initialRefloatTunes ?? []).slice(0, 1000))
      this.tunes.set(tune.tuneId, {
        ...structuredClone(tune),
        identity: { ...tune.identity, packageVersion: tunePackageVersion(tune.identity.packageVersion) },
      });
    this.state.settings.safetyDisclaimerAccepted = options.safetyDisclaimerAccepted ?? false;
    this.state.settings.autoConnectSavedDeviceId = options.autoConnectSavedDeviceId ?? null;
    this.advertising = options.advertising ?? true;
    this.stepAutoConnect();
  }

  disconnectClient(owner: number) {
    this.diagnostics.disconnect(owner);
    if (this.remoteTilt?.owner === owner) this.remoteTilt = null;
  }

  handlePayload(payload: string, owner = 0): Response {
    if (Buffer.byteLength(payload, 'utf8') > MAX_MESSAGE_BYTES) {
      return failure(0, 'invalid_request', 'Message is too large');
    }
    let value: unknown;
    try {
      value = JSON.parse(payload);
    } catch {
      return failure(0, 'invalid_request', 'Invalid JSON');
    }
    return this.handle(value, owner);
  }

  handle(value: unknown, owner = 0): Response {
    const result = this.dispatchRequest(value, owner);
    const method = value && typeof value === 'object' ? (value as { method?: unknown }).method : undefined;
    if ('error' in result && !(typeof method === 'string' && method.startsWith('diagnostics.'))) {
      this.diagnostics.recordRequestFailure();
    }
    return result;
  }

  private disconnect(reason: SessionInterruptionReason) {
    this.cancelAutoConnect();
    const deviceId = this.state.activeConnection?.deviceId;
    if (deviceId) this.refloatDrafts.delete(deviceId);
    if (deviceId && this.uiCheckpoint?.live?.deviceId === deviceId) this.uiCheckpoint = null;
    const activeSessionId = this.activeSessionId;
    if (activeSessionId) this.interruptionReasons.set(activeSessionId, reason);
    this.activeSessionId = undefined;
    const pausedRide =
      activeSessionId && this.state.activeConnection?.savedDeviceId
        ? {
            sessionId: activeSessionId,
            savedDeviceId: this.state.activeConnection.savedDeviceId,
            displayName: this.state.activeConnection.displayName ?? 'Board',
            resumeUntil: new Date(Date.now() + this.state.settings.rideResumeWindowMinutes * 60_000).toISOString(),
          }
        : this.state.pausedRide;
    this.change(
      {
        ...this.state,
        activeConnection: null,
        pausedRide,
      },
      Boolean(activeSessionId)
    );
    this.scheduleRideExpiry();
  }

  private removeSession(sessionId: string) {
    this.sessionCatalog = this.sessionCatalog.filter((item) => item.sessionId !== sessionId);
    this.clearSessionDetails(sessionId);
  }

  private clearSessionDetails(sessionId: string) {
    if (this.operation?.sessionId === sessionId && this.operation.status === 'queued') this.cancelOperation();
    this.rideMarkers.delete(sessionId);
    this.sessionCadence.delete(sessionId);
    this.ridingIntervals.delete(sessionId);
    this.tuneHistory.delete(sessionId);
    this.connectionContexts.delete(sessionId);
    this.recordingBreaks.delete(sessionId);
    this.interruptionReasons.delete(sessionId);
  }

  private finalizeSession(sessionId: string, state: 'completed' | 'interrupted') {
    const session = this.findSession({ sessionId });
    if (!session) return;
    const meetsMinimum = this.observedRiding && (session.distanceM ?? 0) >= this.state.settings.minimumSessionDistance;
    if (!meetsMinimum && !this.recordedFault && !this.rideMarkers.has(sessionId)) {
      this.removeSession(sessionId);
      return;
    }
    this.interruptionReasons.delete(sessionId);
    this.sessionCatalog = this.sessionCatalog.map((item) =>
      item.sessionId === sessionId
        ? {
            ...item,
            endedAt: new Date().toISOString(),
            state,
            integrity: state === 'interrupted' ? 'gaps' : item.integrity,
          }
        : item
    );
  }

  private finishRide(sessionId: string) {
    if (this.rideExpiryTimer) clearTimeout(this.rideExpiryTimer);
    this.rideExpiryTimer = undefined;
    this.finalizeSession(sessionId, 'completed');
    this.activeSessionId = undefined;
    this.change(
      {
        ...this.state,
        pausedRide: null,
        activeConnection:
          this.state.activeConnection?.activeSession?.sessionId === sessionId ? null : this.state.activeConnection,
      },
      true
    );
  }
  private scheduleRideExpiry() {
    if (this.rideExpiryTimer) clearTimeout(this.rideExpiryTimer);
    this.rideExpiryTimer = undefined;
    const ride = this.state.pausedRide;
    if (!ride) return;
    this.rideExpiryTimer = setTimeout(
      () => this.expirePausedRide(),
      Math.max(1, Date.parse(ride.resumeUntil) - Date.now())
    );
    this.rideExpiryTimer.unref?.();
  }
  private expirePausedRide() {
    const ride = this.state.pausedRide;
    if (ride && Date.now() >= Date.parse(ride.resumeUntil)) this.finishRide(ride.sessionId);
  }
  private dispatchRequest(value: unknown, owner = 0): Response {
    if (!value || typeof value !== 'object') {
      return failure(0, 'invalid_request', 'Request must be an object');
    }
    const request = value as Partial<Request>;
    if (!Number.isSafeInteger(request.id) || typeof request.method !== 'string') {
      return failure(0, 'invalid_request', 'Request ID and method are required');
    }
    const id = request.id!;
    const params = asObject(request.params);
    if (!params) return failure(id, 'invalid_request', 'Params must be an object');

    if (request.method.startsWith('diagnostics.')) return this.diagnostics.handle(id, request.method, params, owner);
    this.expirePausedRide();
    switch (request.method as BackendMethod) {
      case 'uiState.get':
        if (Object.keys(params).length) return failure(id, 'invalid_request', 'Invalid checkpoint request');
        return success(id, structuredClone(this.uiCheckpoint));
      case 'uiState.set':
        if (
          Object.keys(params).length !== 1 ||
          !('checkpoint' in params) ||
          (params.checkpoint !== null && !validUiCheckpoint(params.checkpoint))
        )
          return failure(id, 'invalid_request', 'Invalid checkpoint');
        this.uiCheckpoint = structuredClone(params.checkpoint as UiCheckpoint | null);
        return success(id, { accepted: true });
      case 'state.get':
        return success(id, this.state);
      case 'permissions.recover': {
        if (
          Object.keys(params).some((key) => !['permission', 'action'].includes(key)) ||
          !['bluetooth', 'location', 'backgroundLocation', 'notifications', 'liveUpdates'].includes(
            String(params.permission)
          ) ||
          !['requestPermission', 'openSettings'].includes(String(params.action))
        )
          return failure(id, 'invalid_request', 'Unknown permission or action');
        if (this.state.permissions.some((row) => row.pending))
          return failure(id, 'conflict', 'Permission presentation is pending');
        const row = this.state.permissions.find((row) => row.permission === params.permission);
        const deniedNotificationSettings =
          row?.permission === 'notifications' && row.status === 'denied' && params.action === 'openSettings';
        if (!row || (row.action !== params.action && !deniedNotificationSettings))
          return failure(id, 'invalid_state', 'Permission action changed. Refresh and try again.');
        // Presentation never invents an OS grant. Tests explicitly supply later observations.
        return success(id, this.state.permissions);
      }
      case 'bluetooth.requestPermission':
        return success(id, this.state.bluetooth);
      case 'location.requestPermission':
        if (this.state.permissions.some((row) => row.pending))
          return failure(id, 'conflict', 'Permission presentation is pending');
        return success(id, this.state.location);
      case 'location.openSettings':
        if (this.state.permissions.some((row) => row.pending))
          return failure(id, 'conflict', 'Permission presentation is pending');
        if (this.state.location.permissionAction !== 'openSettings')
          return failure(id, 'invalid_state', 'Permission action changed');
        return success(id, this.state.location);
      case 'bluetooth.scan':
        if (
          this.state.permissions.some(
            (row) =>
              row.permission === 'location' &&
              !row.optional &&
              (row.status !== 'granted' || row.accuracy !== 'precise' || row.servicesEnabled !== true)
          )
        )
          return failure(
            id,
            'permission_required',
            'Precise location and Location services are required for discovery'
          );
        this.change({
          ...this.state,
          bluetooth: { ...this.state.bluetooth, scanning: false },
          discoveredDevices: [
            this.standaloneBms
              ? {
                  ...discoveredBms,
                  savedDeviceId:
                    this.state.savedDevices.find((entry) => entry.deviceHistoryId === mockBmsHistoryId)
                      ?.savedDeviceId ?? null,
                }
              : discoveredBoard,
          ],
        });
        this.scheduleDiscoveryExpiry();
        this.observeAutoConnect(discoveredBoard);
        return accepted(id);
      case 'device.connect': {
        const deviceId = string(params.deviceId);
        const trackingMode = params.trackingMode;
        if (!deviceId) return failure(id, 'invalid_request', 'deviceId is required');
        if (trackingMode !== 'saved' && trackingMode !== 'guest') {
          return failure(id, 'invalid_request', 'trackingMode must be saved or guest');
        }
        this.cancelAutoConnect();
        const active = this.state.activeConnection;
        if (active && (active.deviceId !== deviceId || active.state !== 'failed')) {
          return failure(id, 'invalid_state', 'A board is already active');
        }
        if (active && active.trackingMode !== trackingMode) {
          return failure(id, 'invalid_state', 'A retry must keep the active tracking mode');
        }
        if (this.standaloneBms && deviceId === discoveredBms.deviceId) {
          this.connectStandaloneBms(trackingMode, this.standaloneBms);
          return accepted(id);
        }
        if (!active && deviceId !== discoveredBoard.deviceId) {
          return failure(id, 'not_found', 'Device is no longer available');
        }
        const savedDeviceId =
          trackingMode === 'saved' ? (discoveredBoard.savedDeviceId ?? savedBoard.savedDeviceId) : null;
        const savedDevice = savedDeviceId
          ? this.state.savedDevices.find((value) => value.savedDeviceId === savedDeviceId)
          : undefined;
        if (trackingMode === 'saved' && !savedDevice) {
          return failure(id, 'not_found', 'Saved board is not available');
        }
        const paused = this.state.pausedRide;
        const resumable =
          trackingMode === 'saved' && paused?.savedDeviceId === savedDeviceId
            ? this.sessionCatalog.find((s) => s.sessionId === paused.sessionId)
            : undefined;
        if (paused && !resumable) this.finishRide(paused.sessionId);
        if (this.rideExpiryTimer) clearTimeout(this.rideExpiryTimer);
        this.rideExpiryTimer = undefined;
        this.activeSessionId =
          trackingMode === 'saved' ? (resumable?.sessionId ?? `session-${this.nextSession++}`) : undefined;
        if (this.discoveryExpiryTimer) clearTimeout(this.discoveryExpiryTimer);
        this.discoveryExpiryTimer = undefined;
        const activeSession: SessionSummary | null =
          resumable ??
          (this.activeSessionId
            ? {
                ...session,
                sessionId: this.activeSessionId,
                deviceHistoryId: savedDevice?.deviceHistoryId ?? session.deviceHistoryId,
                displayName: savedDevice?.displayName ?? session.displayName,
                startedAt: new Date().toISOString(),
                endedAt: null,
                state: 'active' as const,
                sampleCount: 0,
                ridingElapsedMs: 0,
                distanceM: 0,
                maxSpeedMps: null,
                totalElapsedMs: 0,
              }
            : null);
        if (activeSession && !resumable) {
          this.observedRiding = false;
          this.recordedFault = false;
          this.sessionCadence.set(activeSession.sessionId, {
            expectedPersistenceMs: this.state.settings.idlePersistIntervalMs,
            ridingPersistenceMs: this.state.settings.ridingPersistIntervalMs,
          });
          this.sessionCatalog = [activeSession, ...this.sessionCatalog];
        }
        this.refloatGeneration++;
        this.change(
          {
            ...this.state,
            discoveredDevices: [],
            pausedRide: null,
            activeConnection: {
              ...discoveredBoard,
              state: 'ready',
              deviceKind: 'board',
              trackingMode,
              savedDeviceId,
              displayName: savedDevice?.displayName ?? discoveredBoard.name,
              controllerConnection: { kind: 'direct' },
              transportFirmware: {
                vescVersion: '6.06',
                hardwareName: 'Express',
                firmwareName: 'VESC Express',
                testVersion: 0,
              },
              controllerCandidates: [],
              connectionIssue: null,
              connectionWarning: null,
              bms: { status: 'discovering', connection: null, candidates: [], latestSnapshot: null },
              refloatControls: readyRefloatControls(),
              refloatSupport: { mode: 'verified', alertHistorySupported: true },
              refloatConfiguration: {
                availability: this.deferRefloatSchema ? 'deferred' : 'ready',
                writeBlockReason: null,
                tuneApplySupported: !this.deferRefloatSchema,
                ridingTuneApplySupported: !this.deferRefloatSchema,
                writable: !this.deferRefloatSchema,
                packageVersion: this.deferRefloatSchema ? null : refloatIdentity.packageVersion,
                schemaFingerprint: this.deferRefloatSchema ? null : refloatIdentity.schemaFingerprint,
                wireSignature: this.deferRefloatSchema ? null : refloatIdentity.wireSignature,
                currentLoaded: true,
                defaultLoaded: false,
                pendingOperation: null,
              },
              bmsConfiguration: null,
              controllerActions: { shutdownAvailable: false, pendingAction: null },
              activeSession,
              latestSample: null,
              batteryEstimate: emptyEstimate(),
              batteryWarning: null,
              bmsHighCell: null,
              liveWidgetSlots: [...defaultLiveWidgetSlots],
              latestLocation: null,
              currentLimits: {
                motorCurrentMaxA: 100,
                motorCurrentMinA: -100,
                batteryCurrentMaxA: 50,
                batteryCurrentMinA: -20,
                batterySeriesCells: 18,
              },
              firmware: {
                vescVersion: '6.06',
                packageName: 'refloat',
                packageVersion: '1.3.0',
                hardwareName: 'Express',
                accessMode: 'readWrite',
                supported: true,
              },
            },
          },
          Boolean(activeSession)
        );
        return accepted(id);
      }
      case 'device.selectController': {
        const deviceId = string(params.deviceId);
        const canId = integer(params.canId);
        if (!deviceId || canId === null || canId < 0 || canId > 253) {
          return failure(id, 'invalid_request', 'Valid deviceId and CAN ID are required');
        }
        const active = this.state.activeConnection;
        const candidate = this.pendingCandidates.find((value) => value.canId === canId);
        if (
          !active ||
          active.deviceId !== deviceId ||
          active.state !== 'selecting_controller' ||
          !candidate?.vescSupported
        ) {
          return failure(id, 'invalid_state', 'Controller selection is no longer available');
        }
        if (active.trackingMode === 'saved') {
          const profile = this.profiles.get(active.savedDeviceId ?? '');
          if (!profile) return failure(id, 'invalid_state', 'Saved board is unavailable');
          const updated = {
            ...profile,
            revision: profile.revision + 1,
            values: { ...profile.values, preferredCanId: canId },
          };
          this.profiles.set(profile.savedDeviceId, updated);
        }
        this.pendingCandidates = [];
        this.change({
          ...this.state,
          activeConnection: {
            ...active,
            state: 'identifying',
            refloatSupport: null,
            controllerConnection: { kind: 'can', canId },
            controllerCandidates: [],
            connectionIssue: null,
          },
        });
        return accepted(id);
      }
      case 'savedDevice.update': {
        const savedDeviceId = string(params.savedDeviceId);
        const expectedRevision = number(params.expectedRevision);
        const current = this.state.savedDevices.find((device) => device.savedDeviceId === savedDeviceId);
        const name = params.customDisplayName;
        if (!current || expectedRevision === null || (name !== null && typeof name !== 'string')) {
          return failure(id, 'invalid_request', 'Valid saved device update parameters are required');
        }
        if (current.revision !== expectedRevision) {
          return failure(id, 'conflict', 'Saved device revision changed');
        }
        const customDisplayName = typeof name === 'string' && name.trim() ? name.trim() : null;
        const updated = {
          ...current,
          revision: current.revision + 1,
          customDisplayName,
          displayName: customDisplayName ?? current.advertisedName ?? current.bluetoothIdentifier ?? 'Board',
        };
        this.change({
          ...this.state,
          savedDevices: this.state.savedDevices.map((device) =>
            device.savedDeviceId === savedDeviceId ? updated : device
          ),
          activeConnection:
            this.state.activeConnection?.savedDeviceId === savedDeviceId
              ? {
                  ...this.state.activeConnection,
                  name: updated.displayName,
                  displayName: updated.displayName,
                }
              : this.state.activeConnection,
        });
        return success(id, updated);
      }
      case 'savedDevice.delete': {
        const savedDeviceId = string(params.savedDeviceId);
        if (
          Object.keys(params).length !== 1 ||
          !savedDeviceId ||
          savedDeviceId.includes('\0') ||
          Buffer.byteLength(savedDeviceId) > 128
        )
          return failure(id, 'invalid_request', 'A valid saved board ID is required');
        const current = this.state.savedDevices.find((device) => device.savedDeviceId === savedDeviceId);
        if (!current) return accepted(id);
        if (this.state.activeConnection?.savedDeviceId === savedDeviceId) {
          return failure(id, 'invalid_state', 'Disconnect the board before forgetting it');
        }
        if (this.state.pausedRide?.savedDeviceId === savedDeviceId) {
          return failure(id, 'invalid_state', 'End the paused ride before forgetting this board');
        }
        this.sessionCatalog = this.sessionCatalog.filter((item) => {
          if (item.deviceHistoryId !== current.deviceHistoryId) return true;
          this.clearSessionDetails(item.sessionId);
          return false;
        });
        this.profiles.delete(current.savedDeviceId);
        this.change(
          {
            ...this.state,
            savedDevices: this.state.savedDevices.filter((device) => device.savedDeviceId !== savedDeviceId),
            settings:
              this.state.settings.autoConnectSavedDeviceId === savedDeviceId
                ? { ...this.state.settings, autoConnectSavedDeviceId: null, revision: this.state.settings.revision + 1 }
                : this.state.settings,
          },
          true
        );
        return accepted(id);
      }
      case 'session.extendPause': {
        if (Object.keys(params).length !== 1 || typeof params.sessionId !== 'string' || !params.sessionId)
          return failure(id, 'invalid_request', 'Session ID is required');
        const ride = this.state.pausedRide;
        if (!ride || ride.sessionId !== params.sessionId)
          return failure(id, 'invalid_state', 'Ride is no longer paused');
        const resumeUntil = new Date(
          Math.max(Date.parse(ride.resumeUntil), Date.now() + this.state.settings.rideResumeWindowMinutes * 60_000)
        ).toISOString();
        this.change({ ...this.state, pausedRide: { ...ride, resumeUntil } });
        this.scheduleRideExpiry();
        return accepted(id);
      }
      case 'session.end': {
        if (Object.keys(params).length !== 1 || typeof params.sessionId !== 'string')
          return failure(id, 'invalid_request', 'Session ID is required');
        if (
          this.state.activeConnection?.activeSession?.sessionId !== params.sessionId &&
          this.state.pausedRide?.sessionId !== params.sessionId
        )
          return failure(id, 'invalid_state', 'Ride is no longer current');
        this.cancelAutoConnect();
        this.finishRide(params.sessionId);
        return accepted(id);
      }
      case 'device.disconnect':
        this.disconnect('pause');
        return accepted(id);
      case 'controller.shutdown':
        if (Object.keys(params).length !== 0) {
          return failure(id, 'invalid_request', 'Controller shutdown takes no parameters');
        }
        return this.shutdownController(id);
      case 'refloat.control.set': {
        if (
          Object.keys(params).sort().join(',') !== 'control,enabled' ||
          !isRefloatControl(params.control) ||
          typeof params.enabled !== 'boolean'
        ) {
          return failure(id, 'invalid_request', 'A supported control and boolean enabled value are required');
        }
        return this.setRefloatControl(id, params.control, params.enabled);
      }
      case 'refloat.remoteTilt.input': {
        const { gestureId, phase, input } = params;
        if (
          typeof gestureId !== 'string' ||
          gestureId.length !== 36 ||
          !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(gestureId) ||
          (phase === 'end'
            ? Object.keys(params).length !== 2
            : (phase !== 'begin' && phase !== 'update') ||
              Object.keys(params).length !== 3 ||
              typeof input !== 'number' ||
              !Number.isInteger(input) ||
              Math.abs(input) > 100)
        ) {
          return failure(id, 'invalid_request', 'Invalid Remote tilt input');
        }
        if (!this.remoteTiltEnabled) return failure(id, 'invalid_state', 'Remote tilt is unavailable');
        const now = performance.now();
        if (this.remoteTilt && this.remoteTilt.expires <= now) this.remoteTilt = null;
        const ownsGesture = this.remoteTilt?.id === gestureId && this.remoteTilt.owner === owner;
        if (phase === 'end') {
          if (ownsGesture) this.remoteTilt = null;
          return accepted(id);
        }
        const availability = this.state.activeConnection?.refloatControls?.remoteTilt;
        if (this.foreground && availability === 'waitingForTelemetry' && phase === 'update' && ownsGesture) {
          return accepted(id);
        }
        if (
          availability !== 'ready' ||
          !this.foreground ||
          (phase === 'begin' ? this.remoteTilt !== null : !ownsGesture)
        ) {
          return failure(id, 'invalid_state', 'Remote tilt is unavailable');
        }
        this.remoteTilt = { id: gestureId, owner, input: input as number, expires: now + 500 };
        return accepted(id);
      }
      case 'refloat.fatalError.clear':
        if (Object.keys(params).length !== 0) {
          return failure(id, 'invalid_request', 'Fatal error clear takes no parameters');
        }
        return this.clearRefloatFatalError(id);
      case 'refloat.configuration.draft.get': {
        if (Object.keys(params).join(',') !== 'deviceId' || !string(params.deviceId))
          return failure(id, 'invalid_request', 'Invalid draft request');
        if (params.deviceId !== this.state.activeConnection?.deviceId || this.state.activeConnection?.state !== 'ready')
          return failure(id, 'invalid_state', 'Board is unavailable');
        return success(id, structuredClone(this.refloatDrafts.get(String(params.deviceId)) ?? null));
      }
      case 'refloat.configuration.draft.set': {
        if (
          Object.keys(params).length !== 3 ||
          Object.keys(params).some((key) => !['deviceId', 'baseRevision', 'draft'].includes(key)) ||
          !string(params.deviceId) ||
          !Number.isSafeInteger(params.baseRevision) ||
          !validRefloatEditorDraft(params.draft)
        )
          return failure(id, 'invalid_request', 'Invalid editor draft');
        if (
          params.deviceId !== this.state.activeConnection?.deviceId ||
          this.state.activeConnection?.state !== 'ready' ||
          !sameRefloatIdentity(params.draft.identity, this.configurationIdentity())
        )
          return failure(id, 'invalid_state', 'Configuration changed');
        if (params.baseRevision !== this.refloatCurrentRevision && params.baseRevision !== 1)
          return failure(id, 'conflict', 'Configuration changed');
        if (!this.refloatDrafts.has(String(params.deviceId)) && this.refloatDrafts.size >= 128)
          return failure(id, 'unavailable', 'Draft capacity reached');
        this.refloatDrafts.set(String(params.deviceId), structuredClone(params.draft));
        return success(id, { accepted: true });
      }
      case 'speedCalibration.start': {
        if (
          Object.keys(params).length !== 1 ||
          typeof params.diameterMm !== 'number' ||
          !Number.isFinite(params.diameterMm) ||
          params.diameterMm < 100 ||
          params.diameterMm > 600
        )
          return failure(id, 'invalid_request', 'Enter a valid wheel diameter');
        if (
          !this.state.activeConnection ||
          this.state.activeConnection.deviceKind !== 'board' ||
          this.state.activeConnection.state !== 'ready' ||
          ['collecting', 'refining'].includes(this.state.speedCalibration.status)
        )
          return failure(id, 'invalid_state', 'Connect a board before calibrating');
        if (
          !this.state.permissions.some(
            (p) => p.permission === 'location' && p.status === 'granted' && p.servicesEnabled !== false
          )
        )
          return failure(id, 'permission_required', 'Allow location before calibrating');
        this.calibrationDeadline = Date.now() + 180_000;
        this.change({
          ...this.state,
          speedCalibration: {
            ...emptySpeedCalibration,
            measurementStatus: 'waitingGps',
            status: 'collecting',
            currentDiameterMm: this.state.speedCalibration.currentDiameterMm,
            startingDiameterMm: this.state.speedCalibration.currentDiameterMm ?? params.diameterMm,
          },
        });
        return success(id, { accepted: true });
      }
      case 'speedCalibration.finish': {
        if (Object.keys(params).length) return failure(id, 'invalid_request', 'Unexpected parameters');
        const c = this.state.speedCalibration;
        if (c.status === 'ready' || c.status === 'applied') return success(id, { accepted: true });
        if (c.status !== 'refining' || c.recommendedDiameterMm === null)
          return failure(id, 'invalid_state', 'A reliable result is not ready');
        this.diagnostics.recordCalibrationComplete();
        this.change({ ...this.state, speedCalibration: { ...c, status: 'ready', measurementStatus: 'ready' } });
        return success(id, { accepted: true });
      }
      case 'speedCalibration.cancel': {
        if (Object.keys(params).length) return failure(id, 'invalid_request', 'Unexpected parameters');
        this.change({
          ...this.state,
          speedCalibration: {
            ...emptySpeedCalibration,
            currentDiameterMm: this.state.speedCalibration.currentDiameterMm,
          },
        });
        return success(id, { accepted: true });
      }
      case 'speedCalibration.apply': {
        if (Object.keys(params).length) return failure(id, 'invalid_request', 'Unexpected parameters');
        const c = this.state.speedCalibration;
        if (!c.applyAvailable) return failure(id, 'invalid_state', 'Wheel diameter cannot be applied');
        this.change({
          ...this.state,
          speedCalibration: {
            ...c,
            status: 'applied',
            currentDiameterMm: c.recommendedDiameterMm,
            applyAvailable: false,
            applyBlockReason: 'applied',
          },
        });
        return success(id, { accepted: true });
      }
      case 'refloat.configuration.open': {
        if (Object.keys(params).length !== 0)
          return failure(id, 'invalid_request', 'Configuration open takes no parameters');
        const active = this.state.activeConnection;
        if (active?.refloatConfiguration?.availability === 'deferred') {
          this.change({
            ...this.state,
            activeConnection: {
              ...active,
              refloatConfiguration: {
                ...active.refloatConfiguration,
                availability: 'loading',
                pendingOperation: 'schema',
                schemaDownload: { received: 400, total: 1600 },
              },
            },
          });
          this.change({
            ...this.state,
            activeConnection: {
              ...active,
              refloatConfiguration: {
                ...active.refloatConfiguration,
                availability: 'ready',
                writable: active.firmware?.accessMode === 'readWrite',
                packageVersion: refloatIdentity.packageVersion,
                schemaFingerprint: refloatIdentity.schemaFingerprint,
                wireSignature: refloatIdentity.wireSignature,
              },
            },
          });
        }
        const summary = this.state.activeConnection?.refloatConfiguration;
        return summary ? success(id, summary) : failure(id, 'invalid_state', 'Refloat configuration is unavailable');
      }
      case 'bms.configuration.open':
      case 'bms.configuration.schema':
      case 'bms.configuration.read':
      case 'bms.configuration.write':
        return this.configureBms(id, request.method, params);
      case 'refloat.configuration.schema': {
        if (Object.keys(params).some((key) => key !== 'cursor')) {
          return failure(id, 'invalid_request', 'Configuration schema parameters are invalid');
        }
        const summary = this.state.activeConnection?.refloatConfiguration;
        if (!summary || summary.availability !== 'ready') return failure(id, 'invalid_state', 'Schema is unavailable');
        const page = decodeRefloatPageCursor(params.cursor);
        const pages = [
          { group: 'General', subgroup: 'Balance', fields: refloatFields.slice(0, 1) },
          { group: 'Lighting', subgroup: 'Startup defaults', fields: refloatFields.slice(1) },
        ];
        if (this.remoteTiltEnabled)
          pages.push({ group: 'Remote', subgroup: 'Remote Tiltback', fields: remoteTiltFields });
        const schema = page === null ? undefined : pages[page];
        if (!schema || page === null) return failure(id, 'invalid_request', 'Schema cursor is invalid');
        return success(id, {
          identity: { ...refloatIdentity, packageVersion: summary.packageVersion ?? refloatIdentity.packageVersion },
          ...schema,
          nextCursor: page + 1 < pages.length ? encodeRefloatPageCursor(page + 1) : null,
        });
      }
      case 'refloat.configuration.read': {
        if (
          Object.keys(params).some((key) => !['source', 'refresh'].includes(key)) ||
          ('refresh' in params && typeof params.refresh !== 'boolean') ||
          (params.source !== 'current' && params.source !== 'default')
        ) {
          return failure(id, 'invalid_request', 'Configuration source must be current or default');
        }
        const active = this.state.activeConnection;
        const summary = active?.refloatConfiguration;
        if (
          !active ||
          !summary ||
          summary.availability !== 'ready' ||
          (params.refresh === false && active.state !== 'ready')
        )
          return failure(id, 'invalid_state', 'Configuration is unavailable');
        if (
          params.source === 'current' &&
          (active.refloatControls?.flywheelEnabled ||
            (active.refloatSupport?.mode === 'limited' && active.latestSample?.packageMode !== 'normal'))
        ) {
          return failure(id, 'invalid_state', 'Current configuration is unavailable in flywheel mode');
        }
        const source = params.source;
        const values = source === 'current' ? this.refloatCurrentValues : this.refloatDefaultValues;
        if (params.refresh !== false || !(source === 'current' ? summary.currentLoaded : summary.defaultLoaded))
          this.change({
            ...this.state,
            activeConnection: {
              ...active,
              refloatConfiguration: {
                ...summary,
                currentLoaded: source === 'current' || summary.currentLoaded,
                defaultLoaded: source === 'default' || summary.defaultLoaded,
                writable:
                  source === 'current'
                    ? (active.refloatSupport?.mode !== 'limited' || this.limitedFixtureWritable) &&
                      active.firmware?.accessMode === 'readWrite'
                    : summary.writable,
              },
            },
          });
        return success(id, {
          identity: { ...refloatIdentity, packageVersion: summary.packageVersion ?? refloatIdentity.packageVersion },
          revision: source === 'current' ? this.refloatCurrentRevision : 1,
          source,
          values,
        });
      }
      case 'refloat.configuration.write':
        return this.writeRefloatConfiguration(id, params);
      case 'refloat.tune.refresh': {
        if (Object.keys(params).length) return failure(id, 'invalid_request', 'Tune refresh takes no parameters');
        const active = this.state.activeConnection;
        const summary = active?.refloatConfiguration;
        if (
          active?.state !== 'ready' ||
          !summary ||
          summary.pendingOperation ||
          !['ready', 'deferred'].includes(summary.availability) ||
          active.refloatControls?.flywheelEnabled ||
          (active.refloatSupport?.mode === 'limited' && active.latestSample?.packageMode !== 'normal')
        )
          return failure(id, 'invalid_state', 'Current settings are unavailable.');
        this.refloatCurrentRevision++;
        this.change({
          ...this.state,
          activeConnection: { ...active, refloatConfiguration: { ...summary, currentLoaded: true } },
        });
        return success(id, { accepted: true });
      }
      case 'refloat.tune.preview':
      case 'refloat.tune.capture': {
        const preview = request.method === 'refloat.tune.preview';
        const overwrite = 'tuneId' in params;
        const allowed = preview ? ['page'] : overwrite ? ['tuneId', 'expectedRevision'] : ['name', 'description'];
        if (
          !string(params.observationId) ||
          Object.keys(params).some((key) => key !== 'observationId' && !allowed.includes(key))
        )
          return failure(id, 'invalid_request', 'Invalid Tune parameters');
        if (!this.canObserveTune() || params.observationId !== this.tuneObservationId())
          return failure(
            id,
            'invalid_state',
            'Current settings are unavailable or changed. Close this dialog and refresh Tunes.'
          );
        const fields = this.configurationFields.filter((field) => field.tunable);
        const values = Object.fromEntries(fields.map((field) => [field.name, this.refloatCurrentValues[field.name]]));
        if (!validRefloatTuneValues(values)) return failure(id, 'invalid_state', 'Incomplete Tune');
        if (preview)
          return params.page === 0
            ? success(id, { fields, values, more: false })
            : failure(id, 'invalid_request', 'Invalid preview page');
        const identity = this.configurationIdentity();
        if (!overwrite)
          return this.createRefloatTune(id, {
            ...params,
            identity,
            sourceRevision: this.refloatCurrentRevision,
            values,
          });
        const existing = this.tunes.get(String(params.tuneId));
        if (!existing) return failure(id, 'not_found', 'Tune was not found');
        if (!sameRefloatTuneIdentity(existing.identity, identity))
          return failure(id, 'invalid_state', 'Incompatible Tune');
        return this.updateRefloatTune(id, {
          ...params,
          name: existing.name,
          description: existing.description,
          values,
        });
      }
      case 'refloat.tune.list':
        return this.listRefloatTunes(id, params);
      case 'refloat.tune.get': {
        const tune = string(params.tuneId) ? this.tunes.get(String(params.tuneId)) : undefined;
        return tune ? success(id, tune) : failure(id, 'not_found', 'Tune was not found');
      }
      case 'refloat.tune.create':
        return this.createRefloatTune(id, params);
      case 'refloat.tune.update':
        return this.updateRefloatTune(id, params);
      case 'refloat.tune.delete':
        return this.deleteRefloatTune(id, params);
      case 'refloat.tune.apply': {
        const identity = this.configurationIdentity();
        const tune = string(params.tuneId) ? this.tunes.get(String(params.tuneId)) : undefined;
        if (!tune) return failure(id, 'not_found', 'Tune was not found');
        if (integer(params.expectedRevision) !== tune.revision) return failure(id, 'conflict', 'Tune revision changed');
        if (!sameRefloatTuneIdentity(tune.identity, identity) || !validRefloatTuneValues(tune.values))
          return failure(id, 'invalid_state', 'Tune configuration is incompatible');
        return this.writeRefloatConfiguration(
          id,
          {
            packageVersion: identity.packageVersion,
            schemaFingerprint: identity.schemaFingerprint,
            wireSignature: identity.wireSignature,
            baseRevision: params.baseRevision,
            values: { ...this.refloatCurrentValues, ...tune.values },
          },
          true
        );
      }
      case 'announcements.openVoiceSettings': {
        if (Object.keys(params).length) return failure(id, 'invalid_request', 'Unexpected parameters');
        return this.state.announcementAudio.voiceSettingsAvailable
          ? success(id, { accepted: true })
          : failure(id, 'unavailable', 'System voice settings are unavailable');
      }
      case 'announcements.history':
        if (Object.keys(params).length) return failure(id, 'invalid_request', 'Unexpected parameters');
        return success(id, []);
      case 'announcements.test': {
        if (Object.keys(params).length !== 1 || !['speed', 'load', 'combined'].includes(String(params.kind)))
          return failure(id, 'invalid_request', 'Invalid test');
        if (!this.state.settings.announcements.speechEnabled)
          return failure(id, 'invalid_state', 'Spoken alerts are off');
        return success(id, {
          outcome:
            this.state.settings.announcements.volumePercent === 0 || this.state.announcementAudio.status === 'ready'
              ? 'finished'
              : 'unavailable',
        });
      }
      case 'settings.update': {
        const expectedRevision = number(params.expectedRevision);
        const patch = asObject(params.patch);
        if (expectedRevision === null || !patch) {
          return failure(id, 'invalid_request', 'Revision and patch are required');
        }
        if (expectedRevision !== this.state.settings.revision) {
          return failure(id, 'conflict', 'Settings revision changed');
        }
        const allowed = new Set([
          ...Object.keys(recordingSettings),
          'autoConnectSavedDeviceId',
          'announcements',
          'themePreference',
          'accentPreference',
          'remoteTiltDirectionReversed',
          'unitPreferences',
          'liveWidgetSlots',
          'sessionDisplayOptions',
          'locationRecordingEnabled',
          'safetyDisclaimerAccepted',
          'includeGpsLocationWhenExporting',
        ]);
        if ('autoConnectSavedDeviceId' in patch && patch.autoConnectSavedDeviceId !== null) {
          const target = patch.autoConnectSavedDeviceId;
          if (
            typeof target !== 'string' ||
            !target.length ||
            Buffer.byteLength(target, 'utf8') > 128 ||
            target.includes('\0')
          )
            return failure(id, 'invalid_request', 'Invalid auto-connect board');
          const board = this.state.savedDevices.find((board) => board.savedDeviceId === target);
          if (!board) return failure(id, 'not_found', 'Saved board was not found');
          if (!board.bluetoothIdentifier) return failure(id, 'invalid_state', 'Connect to the board locally first');
        }
        if ('announcements' in patch) {
          const a = patch.announcements as import('../src/lib/backend/contract.ts').AnnouncementSettings;
          if (
            !a ||
            Object.keys(a).length !== Object.keys(defaultAnnouncements).length ||
            typeof a.speedEnabled !== 'boolean' ||
            typeof a.loadEnabled !== 'boolean' ||
            typeof a.speechEnabled !== 'boolean' ||
            typeof a.notificationsEnabled !== 'boolean' ||
            typeof a.batteryChargeEnabled !== 'boolean' ||
            typeof a.temperatureEnabled !== 'boolean' ||
            Object.entries(announcementTemperatureRanges).some(([key, { min, max }]) => {
              const value = a[key as keyof typeof announcementTemperatureRanges];
              return !Number.isInteger(value) || value < min || value > max;
            }) ||
            typeof a.footpadEnabled !== 'boolean' ||
            !Number.isInteger(a.footpadDelaySeconds) ||
            a.footpadDelaySeconds < 1 ||
            a.footpadDelaySeconds > 5 ||
            typeof a.lowerOtherAudio !== 'boolean' ||
            !Number.isFinite(a.speedThresholdKph) ||
            !(a.speedThresholdKph > 0 && a.speedThresholdKph <= 200) ||
            !Number.isFinite(a.loadThresholdPercent) ||
            !(a.loadThresholdPercent > 0 && a.loadThresholdPercent <= 100) ||
            !Number.isInteger(a.repeatIntervalSeconds) ||
            a.repeatIntervalSeconds < 1 ||
            a.repeatIntervalSeconds > 60 ||
            !Number.isInteger(a.volumePercent) ||
            a.volumePercent < 0 ||
            a.volumePercent > 100
          )
            return failure(id, 'invalid_request', 'Invalid announcement settings');
          if (!a.lowerOtherAudio && this.state.announcementAudio.loweringControl !== 'adjustable')
            return failure(id, 'unavailable', 'Audio lowering is automatic');
        }
        const normalized = { ...patch };
        for (const [key, rule] of Object.entries(recordingSettings)) {
          if (!Object.hasOwn(patch, key)) continue;
          const value = patch[key];
          if (value === null && rule.default === null) continue;
          if (
            typeof value !== 'number' ||
            !Number.isFinite(value) ||
            (rule.integer && !Number.isInteger(value)) ||
            (!rule.clamp && (value < rule.min || value > rule.max))
          )
            return failure(id, 'invalid_request', 'Invalid recording setting');
          normalized[key] = Math.min(rule.max, Math.max(rule.min, value));
        }
        const preferences = asObject(patch.unitPreferences);
        if (
          !Object.keys(patch).length ||
          Object.keys(patch).some((key) => !allowed.has(key)) ||
          ('accentPreference' in patch && !isAccentPreference(patch.accentPreference)) ||
          ('themePreference' in patch && !['system', 'light', 'dark'].includes(String(patch.themePreference))) ||
          ('remoteTiltDirectionReversed' in patch && typeof patch.remoteTiltDirectionReversed !== 'boolean') ||
          ('sessionDisplayOptions' in patch &&
            (!patch.sessionDisplayOptions ||
              Object.keys(patch.sessionDisplayOptions).length !== 2 ||
              typeof (patch.sessionDisplayOptions as Record<string, unknown>).bothFootpadsOff !== 'boolean' ||
              typeof (patch.sessionDisplayOptions as Record<string, unknown>).oneFootpadOff !== 'boolean')) ||
          ('liveWidgetSlots' in patch &&
            (!Array.isArray(patch.liveWidgetSlots) ||
              patch.liveWidgetSlots.length !== 5 ||
              patch.liveWidgetSlots.some((field) => !liveWidgetFields.includes(field)))) ||
          ('unitPreferences' in patch &&
            (!preferences ||
              Object.keys(preferences).length !== measurementKinds.length ||
              !measurementKinds.every((kind) => preferences[kind] === 'metric' || preferences[kind] === 'imperial'))) ||
          ('locationRecordingEnabled' in patch && typeof patch.locationRecordingEnabled !== 'boolean') ||
          ('safetyDisclaimerAccepted' in patch && typeof patch.safetyDisclaimerAccepted !== 'boolean') ||
          ('includeGpsLocationWhenExporting' in patch && typeof patch.includeGpsLocationWhenExporting !== 'boolean')
        ) {
          return failure(id, 'invalid_request', 'Settings patch is invalid');
        }
        const settings = {
          ...this.state.settings,
          ...normalized,
          revision: this.state.settings.revision + 1,
        };
        const location = locationSummary(this.state.permissions, settings.locationRecordingEnabled);
        this.change({ ...this.state, settings, location });
        if ('autoConnectSavedDeviceId' in patch && patch.autoConnectSavedDeviceId === null) this.cancelAutoConnect();
        this.stepAutoConnect();
        return success(id, settings);
      }
      case 'boardProfile.get': {
        const profile = this.profiles.get(string(params.savedDeviceId) ?? '');
        return profile ? success(id, profile) : failure(id, 'not_found', 'Board Profile was not found');
      }
      case 'boardProfile.update': {
        const savedDeviceId = string(params.savedDeviceId);
        const expectedRevision = number(params.expectedRevision);
        const patch = asObject(params.patch);
        const current = savedDeviceId ? this.profiles.get(savedDeviceId) : undefined;
        if (savedDeviceId && !current) return failure(id, 'not_found', 'Board Profile was not found');
        if (!savedDeviceId || !current || expectedRevision === null || !patch) {
          return failure(id, 'invalid_request', 'Valid profile update parameters are required');
        }
        if (expectedRevision !== current.revision) {
          return failure(id, 'conflict', 'Board Profile revision changed');
        }
        if (patch.lastLiveView != null && !['normal', 'detailed', 'custom'].includes(patch.lastLiveView as string))
          return failure(id, 'invalid_request', 'Invalid last live view');
        if (patch.customDashboard != null && !validCustomDashboard(patch.customDashboard))
          return failure(id, 'invalid_request', 'Invalid custom dashboard');
        if (patch.appearance != null && !validBoardAppearance(patch.appearance))
          return failure(id, 'invalid_request', 'Invalid board appearance');
        if (
          'preferredCanId' in patch &&
          patch.preferredCanId !== null &&
          (integer(patch.preferredCanId) === null ||
            (integer(patch.preferredCanId) ?? -1) < 0 ||
            (integer(patch.preferredCanId) ?? 254) > 253)
        ) {
          return failure(id, 'invalid_request', 'Preferred CAN ID must be 0 through 253');
        }
        if (
          'preferredBmsCanId' in patch &&
          patch.preferredBmsCanId !== null &&
          (integer(patch.preferredBmsCanId) === null ||
            (integer(patch.preferredBmsCanId) ?? -1) < 0 ||
            (integer(patch.preferredBmsCanId) ?? 254) > 253)
        ) {
          return failure(id, 'invalid_request', 'Preferred BMS CAN ID must be 0 through 253');
        }
        if (
          'liveWidgetSlots' in patch &&
          (!Array.isArray(patch.liveWidgetSlots) ||
            patch.liveWidgetSlots.length !== 5 ||
            patch.liveWidgetSlots.some((field) => !liveWidgetFields.includes(field)))
        )
          return failure(id, 'invalid_request', 'Invalid live box layout');
        if (patch.batteryCellProfileId != null && !batteryCellProfiles.some((p) => p.id === patch.batteryCellProfileId))
          return failure(id, 'invalid_request', 'Unknown battery cell profile');
        if (
          patch.batteryMinimumCellVoltageV != null &&
          (typeof patch.batteryMinimumCellVoltageV !== 'number' ||
            !Number.isFinite(patch.batteryMinimumCellVoltageV) ||
            patch.batteryMinimumCellVoltageV < 2.7 ||
            patch.batteryMinimumCellVoltageV >= 4.2)
        )
          return failure(id, 'invalid_request', 'Empty voltage must be from 2.7 V to below 4.2 V');
        let values;
        try {
          values = applyBatteryPatch(current.values, patch);
        } catch {
          return failure(id, 'invalid_request', 'Invalid battery configuration');
        }
        const updated = {
          ...current,
          revision: current.revision + 1,
          values,
          missingFields: ['seriesCount', 'parallelCount', 'motor'].filter((field) => values[field] == null),
        };
        if (new TextEncoder().encode(JSON.stringify(values)).length > 16384)
          return failure(id, 'invalid_request', 'Board Profile is too large');
        this.profiles.set(savedDeviceId, updated);
        this.change({
          ...this.state,
          savedDevices: this.state.savedDevices.map((device) =>
            device.savedDeviceId === savedDeviceId
              ? {
                  ...device,
                  profileComplete: updated.missingFields.length === 0,
                  appearance: (values.appearance ?? defaultBoardAppearance) as typeof defaultBoardAppearance,
                }
              : device
          ),
        });
        return success(id, updated);
      }
      case 'session.marker.add': {
        const sessionId = string(params.sessionId);
        const operationId = string(params.operationId);
        const found = this.sessionCatalog.find((s) => s.sessionId === sessionId);
        if (!found || sessionId !== this.activeSessionId)
          return failure(id, 'invalid_state', 'No active saved session');
        if (!operationId || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(operationId))
          return failure(id, 'invalid_request', 'Invalid operation ID');
        const rows = this.rideMarkers.get(sessionId) ?? [];
        let marker = rows.find((m) => m.operationId === operationId);
        if (!marker) {
          const elapsedMs = Math.max(found.totalElapsedMs, Date.now() - Date.parse(found.startedAt));
          if (rows.length >= 1000 || (rows.length && elapsedMs - rows.at(-1)!.elapsedMs < 500))
            return failure(id, 'invalid_request', 'Marker limit reached');
          marker = { sequence: found.eventCount, elapsedMs, observedAtMs: Date.now(), operationId, location: null };
          rows.push(marker);
          this.rideMarkers.set(sessionId, rows);
          found.eventCount++;
          found.totalElapsedMs = elapsedMs;
          this.change({
            ...this.state,
            activeConnection: this.state.activeConnection
              ? { ...this.state.activeConnection, activeSession: found }
              : null,
          });
        }
        return success(id, { marker, snapshot: sessionMetadata(found, this.pruned.get(found)).snapshot });
      }
      case 'session.get': {
        const found = this.findSession(params);
        return found
          ? success(id, {
              ...sessionMetadata(found, this.pruned.get(found)),
              recordingBreaks: structuredClone(this.recordingBreaks.get(found.sessionId) ?? []),
              tuneCount: this.tuneHistory.get(found.sessionId)?.length ?? 0,
              connectionContextCount: this.connectionContexts.get(found.sessionId)?.length ?? 0,
              markerCount: this.rideMarkers.get(found.sessionId)?.length ?? 0,
            })
          : failure(id, 'not_found', 'Session was not found');
      }
      case 'session.list': {
        const savedDeviceId = string(params.savedDeviceId);
        const limit = integer(params.limit);
        if (!savedDeviceId) {
          return failure(id, 'invalid_request', 'savedDeviceId is required');
        }
        if (limit === null || limit < 1 || limit > MAX_SESSION_LIST_PAGE) {
          return failure(id, 'invalid_request', 'Session page size must be 1 through 100');
        }
        const board = this.state.savedDevices.find((value) => value.savedDeviceId === savedDeviceId);
        if (!board) return failure(id, 'not_found', 'Saved board was not found');
        const page = this.sessionList(board.deviceHistoryId, params.cursor, limit);
        return page.error ? failure(id, page.error.code, page.error.message) : success(id, page.value);
      }
      case 'session.export.status':
      case 'session.export.cancel': {
        const operationId = string(params.operationId);
        if (
          !operationId ||
          !/^[a-zA-Z0-9-]{1,128}$/.test(operationId) ||
          Object.keys(params).some((key) => key !== 'operationId')
        )
          return failure(id, 'invalid_request', 'Invalid operation ID');
        if (this.exportProgress?.operationId !== operationId) return failure(id, 'not_found', 'Export was not found');
        if (request.method === 'session.export.cancel' && this.exportProgress.phase === 'exporting')
          this.exportProgress.phase = 'cancelled';
        return success(id, { ...this.exportProgress });
      }
      case 'app.clear': {
        if (Object.keys(params).length) return failure(id, 'invalid_request', 'Unexpected parameters');
        if (!this.appIdle()) return failure(id, 'invalid_state', 'Disconnect and end any paused ride first');
        if (this.exportProgress?.phase === 'exporting') return failure(id, 'unavailable', 'An export is running');
        this.stopPruneTimer();
        this.operation = undefined;
        this.pruneMembers.clear();
        this.sessionCatalog = [];
        this.profiles.clear();
        this.tunes.clear();
        this.refloatDrafts.clear();
        this.rideMarkers.clear();
        this.sessionCadence.clear();
        this.ridingIntervals.clear();
        this.tuneHistory.clear();
        this.connectionContexts.clear();
        this.recordingBreaks.clear();
        this.interruptionReasons.clear();
        this.uiCheckpoint = null;
        const defaults = new MockBackend().state.settings;
        this.autoConnect = 'closed';
        this.change(
          {
            ...this.state,
            savedDevices: [],
            sessionOperation: null,
            settings: {
              ...defaults,
              revision: this.state.settings.revision + 1,
              safetyDisclaimerAccepted: this.state.settings.safetyDisclaimerAccepted,
            },
          },
          true
        );
        return accepted(id);
      }
      case 'app.export': {
        if (Object.keys(params).some((key) => key !== 'operationId'))
          return failure(id, 'invalid_request', 'Unexpected parameters');
        if (!this.appIdle()) return failure(id, 'invalid_state', 'Disconnect and end any paused ride first');
        if (params.operationId !== undefined) {
          if (typeof params.operationId !== 'string' || !this.beginBoardExportProgress(params.operationId, 'app'))
            return failure(id, 'unavailable', 'Invalid or busy export');
          this.advanceBoardExport(params.operationId, this.appSessionIds().length);
        }
        return success(id, { fileName: 'float-view-app-transfer.zip', delivery: 'staged' });
      }
      case 'session.export': {
        const hasSession = Object.hasOwn(params, 'sessionId');
        const hasBoard = Object.hasOwn(params, 'savedDeviceId');
        if (
          (Object.hasOwn(params, 'operationId') &&
            (!hasBoard ||
              typeof params.operationId !== 'string' ||
              !/^[a-zA-Z0-9-]{1,128}$/.test(params.operationId))) ||
          hasSession === hasBoard ||
          !['csv', 'float-view-archive'].includes(String(params.format)) ||
          Object.keys(params).some((key) => !['sessionId', 'savedDeviceId', 'format', 'operationId'].includes(key)) ||
          !(hasBoard ? string(params.savedDeviceId) : string(params.sessionId))
        )
          return failure(id, 'invalid_request', 'Choose one session or saved board and an export format');
        if (hasBoard) {
          const sessions = this.boardExportSessions(string(params.savedDeviceId)!);
          if (sessions === null) return failure(id, 'not_found', 'Saved board was not found');
          if (!sessions.length || sessions.length > 10_000)
            return failure(id, 'unavailable', 'No exportable sessions or export limit exceeded');
          if (typeof params.operationId === 'string') {
            if (!this.beginBoardExportProgress(params.operationId, string(params.savedDeviceId)!))
              return failure(id, 'unavailable', 'Export is already running');
            this.advanceBoardExport(params.operationId, sessions.length);
          }
          return success(id, { fileName: `float-view-all-sessions-${params.format}.zip`, delivery: 'staged' });
        }
        const found = this.findSession(params);
        if (!found) return failure(id, 'not_found', 'Session was not found');
        if (found.state === 'active') return failure(id, 'invalid_state', 'End the ride before exporting');
        return success(id, {
          fileName: `${string(params.sessionId)}.${params.format === 'csv' ? 'csv.zip' : 'floatview'}`,
          delivery: 'staged',
        });
      }
      case 'session.delete': {
        const found = this.findSession(params);
        if (!found) return accepted(id);
        this.removeSession(found.sessionId);
        this.change(this.state, true);
        return accepted(id);
      }
      case 'session.prune.preview':
      case 'session.prune.start': {
        const preview = request.method === 'session.prune.preview';
        const all = params.scope === 'all';
        const keys = [
          'scope',
          'targetResolutionSeconds',
          ...(all ? (preview ? [] : ['previewOperationId']) : ['sessionId']),
        ];
        const target = integer(params.targetResolutionSeconds);
        if (
          (!all && params.scope !== 'one') ||
          !target ||
          target < 1 ||
          target > 300 ||
          Object.keys(params).some((k) => !keys.includes(k)) ||
          (all && !preview && !string(params.previewOperationId))
        )
          return failure(id, 'invalid_request', 'Invalid prune request');
        const prior = this.operation;
        if (this.pruneInProgress()) return failure(id, 'invalid_state', 'Pruning already in progress');
        const found = all ? undefined : this.findSession(params);
        if (!all && !found) return failure(id, 'not_found', 'Session was not found');
        if (found?.state === 'active') return failure(id, 'invalid_state', 'Ride still active');
        if (
          all &&
          !preview &&
          (prior?.operationId !== params.previewOperationId ||
            prior?.kind !== 'prunePreview' ||
            prior.scope !== 'all' ||
            prior.status !== 'completed' ||
            prior.targetResolutionSeconds !== target)
        )
          return failure(id, 'invalid_state', 'Preview again before pruning');
        const members = found
          ? [found]
          : this.sessionCatalog.filter(
              (item) =>
                item.state !== 'active' &&
                item.sessionId !== this.state.pausedRide?.sessionId &&
                (preview || this.pruneMembers.has(item))
            );
        const eligible = new Map<SessionSummary, number>();
        let estimatedStoredSampleCount = 0;
        let estimatedReclaimableBytes = 0;
        for (const item of members) {
          const current = this.pruned.get(item);
          const stored = current?.stored ?? item.sampleCount;
          const compatible = !current || (target > current.resolution && target % current.resolution === 0);
          if (!compatible && !all && current?.resolution !== target)
            return failure(id, 'invalid_state', 'Choose a coarser multiple of the current resolution');
          const retained = compatible
            ? Math.min(stored, Math.ceil(item.totalElapsedMs / (target * 1000)) * 8 + 2)
            : stored;
          if (retained < stored) eligible.set(item, retained);
          estimatedStoredSampleCount += retained;
          estimatedReclaimableBytes += (stored - retained) * 256;
        }
        this.pruneMembers = eligible;
        const operation = this.startOperation(
          preview ? 'prunePreview' : 'prune',
          found?.sessionId ?? null,
          all ? 'all' : 'one',
          target,
          members.length
        );
        if (!preview) return success(id, operation);
        const estimate: SessionPrunePreview = {
          operation,
          recordedSampleCount: members.reduce((sum, item) => sum + item.sampleCount, 0),
          estimatedStoredSampleCount,
          estimatedReclaimableBytes,
          skipped: eligible.size === 0,
          skipReason: eligible.size ? null : all ? 'no_eligible_sessions' : 'already_at_or_below_target',
        };
        return success(id, estimate);
      }
      case 'session.prune.resume': {
        if (this.operation?.status !== 'awaitingResume' || this.operation.operationId !== params.operationId)
          return failure(id, 'invalid_state', 'No matching interrupted batch');
        const operation = { ...this.operation, status: 'queued' as const };
        this.operation = operation;
        this.change({ ...this.state, sessionOperation: operation });
        this.advancePrune(operation);
        return success(id, operation);
      }
      case 'session.prune.cancel':
        return this.operation?.operationId === string(params.operationId)
          ? success(id, this.cancelOperation())
          : failure(id, 'not_found', 'Prune operation was not found');
      default:
        return failure(id, 'invalid_request', 'Unknown method');
    }
  }

  simulateSpeedCalibrationProgress(
    status: AppState['speedCalibration']['measurementStatus'],
    acceptedSamples: number,
    progressPercent: number
  ): void {
    const c = this.state.speedCalibration;
    if (
      !['collecting', 'refining'].includes(c.status) ||
      !Number.isInteger(acceptedSamples) ||
      acceptedSamples < c.acceptedSamples ||
      acceptedSamples > 180 ||
      !Number.isInteger(progressPercent) ||
      progressPercent < c.progressPercent ||
      progressPercent > (c.status === 'refining' ? 100 : 95)
    )
      return;
    this.change({
      ...this.state,
      speedCalibration: { ...c, measurementStatus: status, acceptedSamples, progressPercent },
    });
  }

  /** Native fixture observation: no browser or public API may manufacture a GPS result. */
  simulateSpeedCalibrationResult(recommendedMm: number, supported = true): void {
    const c = this.state.speedCalibration;
    if (
      !['collecting', 'refining'].includes(c.status) ||
      !Number.isFinite(recommendedMm) ||
      recommendedMm < 100 ||
      recommendedMm > 600
    )
      return;
    this.calibrationWritable = supported;
    this.change({
      ...this.state,
      speedCalibration: {
        ...c,
        status: 'refining',
        acceptedSamples: Math.max(30, c.acceptedSamples),
        progressPercent: 100,
        measurementStatus: 'ready',
        recommendedDiameterMm: recommendedMm,
      },
    });
  }

  publishTelemetry(
    observation: Partial<
      Pick<LiveSample, 'rideState' | 'firmwareFault' | 'stopCondition' | 'faultHistory' | 'imuTimeoutHistory'>
    > = {}
  ): void {
    const active = this.state.activeConnection;
    if (!active || active.state !== 'ready') return;
    if (active.deviceKind === 'bms') {
      if (this.standaloneBms) this.simulateBmsAttached({ ...this.standaloneBms, observedAt: new Date().toISOString() });
      return;
    }
    if (this.remoteTilt && this.remoteTilt.expires <= performance.now()) this.remoteTilt = null;
    const tiltInput = (this.remoteTilt?.input ?? 0) / 100;
    const tiltLimit = this.refloatCurrentValues.inputtilt_angle_limit;
    const sequence = (active.latestSample?.sequence ?? active.activeSession?.sampleCount ?? 0) + 1;
    const elapsedMs = active.latestSample
      ? active.latestSample.elapsedMs + this.state.settings.ridingPersistIntervalMs
      : Math.max(
          (active.activeSession?.totalElapsedMs ?? 0) + this.state.settings.ridingPersistIntervalMs,
          active.activeSession ? Date.now() - Date.parse(active.activeSession.startedAt) : 0
        );
    const latestSample = {
      sequence,
      observedAt: new Date().toISOString(),
      slowObservedAt: new Date(Date.now() - 250).toISOString(),
      elapsedMs,
      ridingElapsedMs:
        (active.latestSample?.ridingElapsedMs ?? active.activeSession?.ridingElapsedMs ?? 0) +
        (active.latestSample?.rideState === 'riding' ? this.state.settings.ridingPersistIntervalMs : 0),
      rideState: 'riding' as const,
      packageState: 'running' as const,
      packageMode: 'normal' as const,
      footpadState: 'both' as const,
      stopCondition: 'none' as const,
      setpointAdjustment: 'none' as const,
      wheelslip: false,
      darkride: false,
      charging: false,
      alertReason: 'none' as const,
      firmwareFault: null,
      imuTimeoutActive: null,
      imuTimeoutHistory: [],
      fatalErrorLatched: active.refloatControls?.fatalErrorLatched ?? null,
      lastFirmwareFault: null,
      faultHistory: [],
      ...observation,
      packVoltageV: 58.4 - sequence * 0.002,
      load: { duty: 0.42, motor: 0.2, battery: 0.18, winner: { source: 'duty' as const, fraction: 0.42 } },
      dutyCycle: 0.42,
      controllerTempC: 38.2,
      motorTempC: 41.7,
      motorCurrentA: 18.6,
      batteryCurrentA: 8.4,
      erpm: 3240,
      speedKph: 24.3,
      maxSpeedKph: Math.max(active.latestSample?.maxSpeedKph ?? (active.activeSession?.maxSpeedMps ?? 0) * 3.6, 24.3),
      pitchDeg: 1.4,
      balancePitchDeg: 1.1,
      rollDeg: 0.6,
      directionalMotorCurrentA: 17.9,
      filteredMotorCurrentA: 17.4,
      requestedBalanceCurrentA: 20.2,
      boosterCurrentA: 1.2,
      fieldWeakeningCurrentA: 0,
      footpadAdc1V: 2.8,
      footpadAdc2V: 2.75,
      remoteInput: tiltInput,
      setpointDeg: 1,
      atrSetpointDeg: 0.4,
      brakeTiltSetpointDeg: 0,
      torqueTiltSetpointDeg: 0.6,
      turnTiltSetpointDeg: 0,
      remoteSetpointDeg: tiltLimit?.type === 'double' ? tiltInput * tiltLimit.value : 0,
      atrAccelerationDifferenceErpmPerSecond: 180,
      atrSpeedBoost: 0.05,
      distanceM:
        (active.latestSample?.distanceM ?? active.activeSession?.distanceM ?? 0) +
        (active.latestSample?.speedKph == null
          ? 0
          : ((Math.abs(active.latestSample.speedKph) + 24.3) * 0.5 * this.state.settings.ridingPersistIntervalMs) /
            3600),
      odometerM: 12_345 + sequence * 0.675,
      ampHoursDrawnAh: 18.4,
      ampHoursChargedAh: 2.7,
      wattHoursDrawnWh: 812,
      wattHoursChargedWh: 119,
      batteryLevel: 0.68,
      chargingCurrentA: 0,
      chargingVoltageV: 0,
      extensions: {},
    };
    const activeSession = active.activeSession
      ? {
          ...active.activeSession,
          sampleCount: sequence,
          ridingElapsedMs: latestSample.ridingElapsedMs,
          distanceM: latestSample.distanceM,
          totalElapsedMs: elapsedMs,
          maxSpeedMps: latestSample.maxSpeedKph / 3.6,
          maxDutyCycle: latestSample.dutyCycle,
        }
      : null;
    if (activeSession) {
      const intervals = this.ridingIntervals.get(activeSession.sessionId) ?? [];
      if (active.latestSample?.rideState === 'riding' && intervals.length <= MAX_SESSION_RIDE_TIME_INTERVALS) {
        const start = active.latestSample.elapsedMs;
        const last = intervals.at(-1);
        if (last && last[1] === start) last[1] = elapsedMs;
        else intervals.push([start, elapsedMs]);
      }
      this.ridingIntervals.set(activeSession.sessionId, intervals);
      this.sessionCatalog = this.sessionCatalog.map((item) =>
        item.sessionId === activeSession.sessionId ? activeSession : item
      );
    }
    const latestLocation =
      active.trackingMode === 'saved'
        ? {
            latitude: -33.8688,
            longitude: 151.2093,
            accuracyM: 12,
            altitudeM: 24,
            observedAt: latestSample.observedAt,
          }
        : null;
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        latestSample,
        latestLocation,
        activeSession,
        refloatControls: active.refloatControls ? { ...active.refloatControls, fatalErrorClearable: false } : null,
        controllerActions: { shutdownAvailable: false, pendingAction: null },
      },
    });
  }

  get telemetryCadenceMs(): number {
    return this.state.settings.ridingPersistIntervalMs;
  }

  simulatePermissions(permissions: AppState['permissions']): void {
    this.change({
      ...this.state,
      permissions,
      location: locationSummary(permissions, this.state.settings.locationRecordingEnabled),
    });
    this.stepAutoConnect();
  }

  simulateConnectionState(state: 'ready' | 'reconnecting', foreground = true): void {
    const active = this.state.activeConnection;
    if (!active) return;
    if (
      state === 'reconnecting' &&
      active.activeSession &&
      this.interruptionReasons.get(active.activeSession.sessionId) !== 'pause'
    )
      this.interruptionReasons.set(active.activeSession.sessionId, 'connectionLoss');
    if (state === 'reconnecting' && !foreground) {
      this.refloatDrafts.delete(active.deviceId);
      if (this.uiCheckpoint?.live?.deviceId === active.deviceId) this.uiCheckpoint = null;
    }
    const limited =
      this.limitedFixtureVersion !== null && active.firmware?.packageVersion === this.limitedFixtureVersion;
    const refloatControls =
      state === 'reconnecting'
        ? {
            status: 'loading' as const,
            writable: false,
            packageEnabled: null,
            flywheelEnabled: null,
            lightingAvailable: false,
            lightingWritable: false,
            ledsEnabled: null,
            headlightsEnabled: null,
            fatalErrorClearAvailable: false,
            imuTimeoutAvailable: false,
            fatalErrorLatched: null,
            fatalErrorActive: null,
            fatalErrorClearable: null,
            pendingAction: null,
          }
        : limited
          ? limitedRefloatControls(active, this.limitedFixtureWritable)
          : readyRefloatControls();
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        state,
        refloatControls,
        refloatSupport:
          state === 'ready' && active.deviceKind === 'board'
            ? { mode: limited ? 'limited' : 'verified', alertHistorySupported: !limited }
            : null,
        controllerActions: {
          shutdownAvailable: shutdownAvailable({ ...active, state, refloatControls }),
          pendingAction: null,
        },
      },
    });
  }

  simulateRefloatControls(patch: Partial<RefloatControls>): void {
    const active = this.state.activeConnection;
    if (!active?.refloatControls) return;
    const refloatControls = {
      ...active.refloatControls,
      ...(patch.writable === undefined ? {} : { lightingWritable: patch.writable }),
      ...patch,
    };
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        refloatControls,
        controllerActions: {
          shutdownAvailable: shutdownAvailable({ ...active, refloatControls }),
          pendingAction: active.controllerActions.pendingAction,
        },
      },
    });
  }

  simulateRemoteTiltBlock(block: Exclude<RemoteTiltAvailability, 'ready'> | null): void {
    this.remoteTiltBlocked = block;
    if (block === 'configurationRequired' && this.remoteTiltEnabled) {
      this.refloatCurrentRevision += 1;
      this.refloatCurrentValues.inputtilt_remote_type = { type: 'integer', value: 0 };
      this.refloatCurrentValues.inputtilt_angle_limit = { type: 'double', value: 0 };
      this.refloatCurrentValues['remote.max_move_speed'] = { type: 'integer', value: 5 };
    }
    if (this.remoteTiltEnabled) this.change(this.state);
  }

  simulateLimitedRefloat(packageVersion: string, access: 'read' | 'edit' | 'tune' = 'read'): void {
    const active = this.state.activeConnection;
    if (!active?.firmware || !active.refloatConfiguration) return;
    this.limitedFixtureVersion = packageVersion;
    this.limitedFixtureAccess = access;
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        firmware: { ...active.firmware, packageVersion },
        refloatSupport: { mode: 'limited', alertHistorySupported: false },
        refloatControls: limitedRefloatControls(active, this.limitedFixtureWritable),
        refloatConfiguration: {
          ...active.refloatConfiguration,
          packageVersion,
          writable: this.limitedFixtureWritable && active.firmware.accessMode === 'readWrite',
          currentLoaded: active.latestSample?.packageMode === 'normal' && active.refloatConfiguration.currentLoaded,
          tuneApplySupported: access === 'tune' && active.firmware.accessMode === 'readWrite',
          ridingTuneApplySupported: false,
        },
        controllerActions: { shutdownAvailable: false, pendingAction: null },
      },
    });
  }

  simulateRefloatTimeout(): void {
    this.refloatTimeoutOnce = true;
  }

  simulateShutdownOutcome(outcome: 'no-op' | 'disconnect'): void {
    this.shutdownOutcome = outcome;
  }

  simulateRideState(rideState: 'idle' | 'riding' | 'unknown'): void {
    const active = this.state.activeConnection;
    if (!active?.latestSample) return;
    const latestSample = {
      ...active.latestSample,
      rideState,
      ...(rideState === 'idle'
        ? { footpadState: 'none' as const, packageState: 'ready' as const, packageMode: 'normal' as const }
        : {}),
    };
    const available = shutdownAvailable({ ...active, latestSample });
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        latestSample,
        controllerActions: { shutdownAvailable: available, pendingAction: null },
      },
    });
  }

  simulateExternalLighting(ledsEnabled: boolean, headlightsEnabled: boolean): void {
    const controls = this.state.activeConnection?.refloatControls;
    if (!controls || !controls.lightingAvailable) return;
    if (controls.ledsEnabled === ledsEnabled && controls.headlightsEnabled === headlightsEnabled) return;
    this.simulateRefloatControls({ ledsEnabled, headlightsEnabled });
  }

  simulateBmsState(bms: BmsState): void {
    const active = this.state.activeConnection;
    if (!active || !validBmsState(bms)) return;
    this.change({ ...this.state, activeConnection: { ...active, bms } });
  }

  simulateBmsAttached(snapshot: BmsSnapshot, connection: BmsState['connection'] = { kind: 'direct' }): void {
    if (!connection) return;
    this.simulateBmsState({ status: 'attached', connection, candidates: [], latestSnapshot: snapshot });
  }

  simulateStandaloneBms(snapshot: BmsSnapshot): void {
    this.standaloneBms = snapshot;
  }

  private connectStandaloneBms(trackingMode: 'saved' | 'guest', snapshot: BmsSnapshot): void {
    const savedDevices = [...this.state.savedDevices];
    let savedDevice: SavedDevice | undefined;
    if (trackingMode === 'saved') {
      savedDevice = savedDevices.find((entry) => entry.deviceHistoryId === mockBmsHistoryId);
      if (!savedDevice) {
        savedDevice = {
          ...savedBoard,
          deviceKind: 'bms',
          savedDeviceId: 'saved-mock-bms',
          deviceHistoryId: mockBmsHistoryId,
          displayName: discoveredBms.name,
          advertisedName: discoveredBms.name,
          bluetoothIdentifier: discoveredBms.deviceId,
          summary: {
            sessionCount: 0,
            totalRidingElapsedMs: 0,
            totalDistanceM: null,
            mostRecentSessionAt: null,
            totalStorageBytes: 0,
          },
        };
        savedDevices.push(savedDevice);
      }
    }
    this.change({
      ...this.state,
      savedDevices,
      discoveredDevices: [],
      activeConnection: {
        ...discoveredBms,
        trackingMode,
        savedDeviceId: savedDevice?.savedDeviceId ?? null,
        displayName: savedDevice?.displayName ?? discoveredBms.name,
        state: 'ready',
        deviceKind: 'bms',
        firmware: null,
        transportFirmware: { vescVersion: '6.06', hardwareName: 'VBMS32', firmwareName: null, testVersion: 0 },
        controllerConnection: null,
        controllerCandidates: [],
        connectionIssue: null,
        connectionWarning: null,
        bms: { status: 'attached', connection: { kind: 'direct' }, candidates: [], latestSnapshot: snapshot },
        refloatControls: null,
        refloatSupport: null,
        refloatConfiguration: null,
        bmsConfiguration: {
          connectionGeneration: this.state.revision + 1,
          availability: 'unavailable',
          writable: false,
          writeBlockReason: 'currentRequired',
          tuneApplySupported: false,
          ridingTuneApplySupported: false,
          packageVersion: null,
          schemaFingerprint: null,
          wireSignature: null,
          currentLoaded: false,
          defaultLoaded: false,
          pendingOperation: null,
        },
        controllerActions: { shutdownAvailable: false, pendingAction: null },
        activeSession: null,
        latestSample: null,
        batteryEstimate: emptyEstimate(),
        batteryWarning: null,
        bmsHighCell: null,
        liveWidgetSlots: [...defaultLiveWidgetSlots],
        latestLocation: null,
        currentLimits: null,
      },
    });
  }

  private configureBms(id: number, method: string, params: Record<string, unknown>): Response {
    const active = this.state.activeConnection;
    const summary = active?.bmsConfiguration;
    const fixture = bmsConfigurationFixtures['6.06'];
    if (active?.deviceKind !== 'bms' || active.state !== 'ready' || !summary)
      return failure(id, 'invalid_state', 'Standalone BMS configuration is unavailable');
    const identity = {
      packageName: 'bms',
      packageVersion: '6.06',
      schemaFingerprint: fixture.fingerprint,
      wireSignature: fixture.signature,
      connectionGeneration: summary.connectionGeneration,
    };
    if (method.endsWith('.open')) {
      if (Object.keys(params).length) return failure(id, 'invalid_request', 'Configuration open takes no parameters');
      const updated = {
        ...summary,
        packageVersion: identity.packageVersion,
        schemaFingerprint: identity.schemaFingerprint,
        wireSignature: identity.wireSignature,
        availability: 'ready' as const,
        currentLoaded: true,
        writable: true,
        writeBlockReason: null,
      };
      this.change({ ...this.state, activeConnection: { ...active, bmsConfiguration: updated } });
      return success(id, updated);
    }
    if (summary.availability !== 'ready' || params.connectionGeneration !== summary.connectionGeneration)
      return failure(id, 'invalid_state', 'Configuration connection changed');
    if (method.endsWith('.schema')) {
      const prefix = `${identity.connectionGeneration}:`;
      const index =
        params.cursor == null
          ? 0
          : typeof params.cursor === 'string' && params.cursor.startsWith(prefix)
            ? Number(params.cursor.slice(prefix.length))
            : -1;
      const page = Number.isSafeInteger(index) ? fixture.pages[index] : undefined;
      if (!page) return failure(id, 'invalid_request', 'Schema cursor is invalid');
      return success(id, {
        ...page,
        identity,
        nextCursor: index + 1 < fixture.pages.length ? `${prefix}${index + 1}` : null,
      });
    }
    if (method.endsWith('.read')) {
      if (params.source !== 'current' && params.source !== 'default')
        return failure(id, 'invalid_request', 'Configuration source must be current or default');
      if (params.source === 'current' && params.refresh !== false) this.bmsSettingsRevision++;
      if (params.source === 'default' && !summary.defaultLoaded)
        this.change({
          ...this.state,
          activeConnection: { ...active, bmsConfiguration: { ...summary, defaultLoaded: true } },
        });
      return success(id, {
        identity,
        source: params.source,
        revision: this.bmsSettingsRevision,
        values: params.source === 'default' ? fixture.defaultValues : this.bmsSettings,
      });
    }
    if (
      params.packageVersion !== identity.packageVersion ||
      params.schemaFingerprint !== identity.schemaFingerprint ||
      params.wireSignature !== identity.wireSignature ||
      params.baseRevision !== this.bmsSettingsRevision
    )
      return failure(id, 'invalid_state', 'Configuration revision changed');
    const values = params.values as Record<string, RefloatConfigurationValue> | undefined;
    if (
      !values ||
      Object.keys(values).length !== fixture.fieldOrder.length ||
      fixture.pages.some((page) =>
        page.fields.some((field) => {
          const value = values[field.name];
          const expected = fixture.currentValues[field.name];
          if (!value || value.type !== expected?.type || typeof value.value !== typeof expected.value) return true;
          if (typeof value.value === 'string')
            return (
              value.value.includes('\0') || new TextEncoder().encode(value.value).length > (field.maxStringBytes ?? 0)
            );
          if (
            typeof value.value !== 'number' ||
            value.value === this.bmsSettings[field.name]?.value ||
            value.value === fixture.defaultValues[field.name]?.value
          )
            return false;
          return (
            !Number.isFinite(value.value) ||
            (value.type === 'integer' && !Number.isSafeInteger(value.value)) ||
            (field.minimum !== null && value.value < field.minimum) ||
            (field.maximum !== null && value.value > field.maximum) ||
            (field.type === 'enum' && (value.value < 0 || value.value >= field.choices.length))
          );
        })
      )
    )
      return failure(id, 'invalid_request', 'Configuration must contain every valid field');
    this.bmsSettings = structuredClone(values);
    return success(id, {
      identity,
      source: 'current',
      revision: ++this.bmsSettingsRevision,
      values,
      matches: true,
      changedFields: [],
    });
  }

  simulateBmsAmbiguous(candidates: BmsCandidate[]): void {
    this.simulateBmsState({
      status: 'ambiguous',
      connection: null,
      candidates: [...candidates].sort(compareBmsCandidates),
      latestSnapshot: null,
    });
  }

  simulateIdentifying(): void {
    const active = this.state.activeConnection;
    if (!active) return;
    const activeSessionId = active.activeSession?.sessionId;
    this.activeSessionId = undefined;
    if (activeSessionId) this.removeSession(activeSessionId);
    this.change(
      {
        ...this.state,
        activeConnection: {
          ...active,
          state: 'identifying',
          refloatSupport: null,
          savedDeviceId: active.trackingMode === 'saved' ? active.savedDeviceId : null,
          controllerConnection: null,
          controllerCandidates: [],
          connectionIssue: null,
          activeSession: null,
          firmware: null,
        },
      },
      Boolean(activeSessionId)
    );
  }

  simulateCanReady(canId: number): void {
    const active = this.state.activeConnection;
    if (!active || !Number.isInteger(canId) || canId < 0 || canId > 253) return;
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        state: 'ready',
        refloatSupport:
          active.refloatSupport ?? (active.firmware ? { mode: 'verified', alertHistorySupported: true } : null),
        controllerConnection: { kind: 'can', canId },
        transportFirmware: {
          vescVersion: '6.06',
          hardwareName: 'VESC Express T',
          firmwareName: 'VESC Express',
          testVersion: 0,
        },
        firmware: active.firmware ? { ...active.firmware, hardwareName: 'Thor300' } : null,
        controllerCandidates: [],
        connectionIssue: null,
      },
    });
  }

  simulateControllerSelection(candidates: ControllerCandidate[]): void {
    const active = this.state.activeConnection;
    if (!active || candidates.length < 2 || candidates.length > 16) return;
    this.pendingCandidates = [...candidates].sort((left, right) => left.canId - right.canId);
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        state: 'selecting_controller',
        refloatSupport: null,
        controllerConnection: null,
        controllerCandidates: this.pendingCandidates,
        connectionIssue: null,
        activeSession: null,
      },
    });
  }

  simulateCanReplyConflict(): void {
    const active = this.state.activeConnection;
    if (!active) throw new Error('No active connection');
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        connectionWarning: {
          code: 'possible_can_id_conflict',
          message:
            'Duplicate CAN replies may prevent live values and Refloat configuration from loading. Check that your Bluetooth gateway, motor controller, and every receiver/accessory use different CAN IDs, then reconnect.',
        },
      },
    });
  }

  simulateConnectionFailure(
    code: ConnectionIssueCode,
    message: string,
    refloatCompatibility?: import('../src/lib/backend/contract.ts').RefloatCompatibility
  ): void {
    const active = this.state.activeConnection;
    if (!active) return;
    const activeSessionId = active.activeSession?.sessionId;
    this.activeSessionId = undefined;
    if (activeSessionId) this.finalizeSession(activeSessionId, 'interrupted');
    this.change(
      {
        ...this.state,
        activeConnection: {
          ...active,
          state: 'failed',
          refloatSupport: null,
          connectionIssue: {
            code,
            message: message.slice(0, 1_024),
            ...(code === 'unsupported_refloat' && refloatCompatibility
              ? { refloatCompatibility: structuredClone(refloatCompatibility) }
              : {}),
          },
          controllerCandidates: [],
          activeSession: null,
        },
      },
      Boolean(activeSessionId)
    );
  }

  private findSession(params: Record<string, unknown>) {
    const sessionId = string(params.sessionId);
    return this.sessionCatalog.find((item) => item.sessionId === sessionId);
  }

  private configurationIdentity(): RefloatConfigurationIdentity {
    return {
      ...refloatIdentity,
      packageVersion:
        this.state.activeConnection?.refloatConfiguration?.packageVersion ?? refloatIdentity.packageVersion,
    };
  }

  private writeRefloatConfiguration(id: number, params: Record<string, unknown>, tuneApply = false): Response {
    const identity = this.configurationIdentity();
    const active = this.state.activeConnection;
    const summary = active?.refloatConfiguration;
    const values = asObject(params.values);
    const ridingTune = tuneApply && summary?.ridingTuneApplySupported;
    const sample = active?.latestSample;
    const stateAllowed = ridingTune
      ? (sample?.rideState === 'idle' || sample?.rideState === 'riding') &&
        (sample.packageState === 'ready' || sample.packageState === 'running')
      : sample?.rideState === 'idle' && sample.footpadState === 'none' && sample.packageState === 'ready';
    if (
      typeof params.packageVersion !== 'string' ||
      typeof params.schemaFingerprint !== 'string' ||
      integer(params.wireSignature) === null ||
      integer(params.baseRevision) === null ||
      !values ||
      !validRefloatValuesFor(this.configurationFields, values)
    )
      return failure(id, 'invalid_request', 'Complete typed configuration values are required');
    if (
      !active ||
      !summary ||
      !summary.writable ||
      (tuneApply && !summary.tuneApplySupported) ||
      summary.pendingOperation !== null ||
      active.state !== 'ready' ||
      active.refloatControls?.flywheelEnabled ||
      active.refloatControls?.pendingAction !== null ||
      active.controllerActions.pendingAction !== null ||
      !stateAllowed ||
      (active.refloatSupport?.mode === 'limited' && sample?.imuTimeoutActive !== false) ||
      sample?.packageMode !== 'normal'
    )
      return failure(id, 'invalid_state', 'Configuration write is unavailable');
    if (
      params.packageVersion !== identity.packageVersion ||
      params.schemaFingerprint !== identity.schemaFingerprint ||
      params.wireSignature !== identity.wireSignature ||
      params.baseRevision !== this.refloatCurrentRevision
    )
      return failure(id, 'conflict', 'Configuration identity or base revision changed');
    this.refloatCurrentRevision += 1;
    this.refloatCurrentValues = {
      ...(values as Record<string, RefloatConfigurationValue>),
      'meta.is_default': { type: 'boolean', value: false },
    };
    this.captureTune(active);
    const tiltLimit = this.refloatCurrentValues.inputtilt_angle_limit;
    if (
      this.remoteTiltBlocked === 'configurationRequired' &&
      this.refloatCurrentValues.inputtilt_remote_type?.value === 1 &&
      tiltLimit?.type === 'double' &&
      tiltLimit.value > 0 &&
      tiltLimit.value < 30 &&
      this.refloatCurrentValues['remote.max_move_speed']?.value === 0
    ) {
      this.remoteTiltBlocked = 'notBalancing';
    }
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        refloatConfiguration: { ...summary, currentLoaded: true, pendingOperation: null },
      },
    });
    return success(id, {
      identity: identity,
      revision: this.refloatCurrentRevision,
      source: 'current',
      values: this.refloatCurrentValues,
    });
  }

  private tuneObservationId() {
    return `${this.refloatGeneration}-${this.refloatCurrentRevision}`;
  }

  private canObserveTune() {
    const active = this.state.activeConnection;
    const config = active?.refloatConfiguration;
    return (
      active?.state === 'ready' &&
      config?.currentLoaded &&
      !config.pendingOperation &&
      ['ready', 'deferred'].includes(config.availability) &&
      !active.refloatControls?.flywheelEnabled &&
      (active.refloatSupport?.mode !== 'limited' || active.latestSample?.packageMode === 'normal')
    );
  }

  private listRefloatTunes(id: number, params: Record<string, unknown>): Response {
    const observed = params.identity === 'current';
    if (observed && !this.canObserveTune()) {
      return failure(id, 'invalid_state', 'No current Tune observation');
    }
    const identity = observed ? this.configurationIdentity() : validRefloatIdentity(params.identity);
    const limit = integer(params.limit);
    const offset = decodeTuneCursor(params.cursor, identity);
    if (
      (params.identity !== null && !identity) ||
      limit === null ||
      limit < 1 ||
      limit > MAX_REFLOAT_TUNE_LIST_PAGE ||
      offset === null
    ) {
      return failure(id, 'invalid_request', 'Tune list parameters are invalid');
    }
    const matching = [...this.tunes.values()]
      .filter((tune) => !identity || sameRefloatTuneIdentity(tune.identity, identity))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.tuneId.localeCompare(right.tuneId));
    const page = matching.slice(offset, offset + limit);
    const observation = observed
      ? {
          id: this.tuneObservationId(),
          matchingIds: page
            .filter(
              (tune) =>
                validRefloatTuneValues(tune.values) &&
                Object.entries(tune.values).every(([key, value]) => {
                  const actual = this.refloatCurrentValues[key];
                  return actual?.type === value.type && actual.value === value.value;
                })
            )
            .map((tune) => tune.tuneId),
        }
      : undefined;
    const items = page.map((tune) => ({
      tuneId: tune.tuneId,
      revision: tune.revision,
      name: tune.name,
      description: tune.description,
      identity: tune.identity,
      createdAt: tune.createdAt,
      updatedAt: tune.updatedAt,
    }));
    return success(id, {
      observation,
      items,
      nextCursor: offset + limit < matching.length ? encodeTuneCursor(offset + limit, identity) : null,
    });
  }

  private createRefloatTune(id: number, params: Record<string, unknown>): Response {
    const name = boundedText(params.name, MAX_REFLOAT_TUNE_NAME_BYTES, false);
    const description = boundedText(params.description, MAX_REFLOAT_TUNE_DESCRIPTION_BYTES, true);
    const identity = validRefloatIdentity(params.identity);
    const values = asObject(params.values);
    if (
      typeof name !== 'string' ||
      description === undefined ||
      !identity ||
      !sameRefloatIdentity(identity, this.configurationIdentity()) ||
      integer(params.sourceRevision) !== this.refloatCurrentRevision ||
      !values ||
      !validRefloatTuneValues(values)
    )
      return failure(id, 'invalid_request', 'Tune create parameters are invalid or stale');
    const now = new Date().toISOString();
    const tune: RefloatTune = {
      tuneId: `tune-${this.nextTune++}`,
      revision: 1,
      name,
      description,
      identity: { ...identity, packageVersion: tunePackageVersion(identity.packageVersion) },
      values: values as Record<string, RefloatConfigurationValue>,
      createdAt: now,
      updatedAt: now,
    };
    this.tunes.set(tune.tuneId, tune);
    return success(id, tune);
  }

  private updateRefloatTune(id: number, params: Record<string, unknown>): Response {
    const tuneId = string(params.tuneId);
    const current = tuneId ? this.tunes.get(tuneId) : undefined;
    if (!current) return failure(id, 'not_found', 'Tune was not found');
    if (integer(params.expectedRevision) !== current.revision) return failure(id, 'conflict', 'Tune revision changed');
    const name = boundedText(params.name, MAX_REFLOAT_TUNE_NAME_BYTES, false);
    const description = boundedText(params.description, MAX_REFLOAT_TUNE_DESCRIPTION_BYTES, true);
    const values = asObject(params.values);
    const unchanged =
      values &&
      Object.keys(values).length === Object.keys(current.values).length &&
      Object.entries(current.values).every(([key, value]) => {
        const proposed = asObject(values[key]);
        return (
          proposed &&
          Object.keys(proposed).sort().join(',') === 'type,value' &&
          proposed.type === value.type &&
          proposed.value === value.value
        );
      });
    if (
      typeof name !== 'string' ||
      description === undefined ||
      !values ||
      (!unchanged &&
        (!sameRefloatTuneIdentity(current.identity, this.configurationIdentity()) || !validRefloatTuneValues(values)))
    ) {
      return failure(id, 'invalid_request', 'Tune update parameters are invalid');
    }
    const updated = {
      ...current,
      revision: current.revision + 1,
      name,
      description,
      values: values as Record<string, RefloatConfigurationValue>,
      updatedAt: new Date().toISOString(),
    };
    this.tunes.set(tuneId!, updated);
    return success(id, updated);
  }

  private deleteRefloatTune(id: number, params: Record<string, unknown>): Response {
    const tuneId = string(params.tuneId);
    const current = tuneId ? this.tunes.get(tuneId) : undefined;
    if (!current) return accepted(id);
    if (integer(params.expectedRevision) !== current.revision) return failure(id, 'conflict', 'Tune revision changed');
    this.tunes.delete(tuneId!);
    return accepted(id);
  }

  private setRefloatControl(id: number, control: RefloatControl, enabled: boolean): Response {
    const active = this.state.activeConnection;
    const controls = active?.refloatControls;
    const lighting = control === 'leds' || control === 'headlights';
    if (
      !active ||
      active.state !== 'ready' ||
      !controls ||
      controls.status === 'unavailable' ||
      controls.flywheelEnabled === null ||
      !(lighting ? controls.lightingWritable : controls.writable)
    ) {
      return failure(id, 'invalid_state', 'Refloat controls are not writable');
    }
    if (controls.pendingAction !== null) return failure(id, 'invalid_state', 'Another Refloat action is pending');
    if (controls.flywheelEnabled && !(control === 'flywheel' && !enabled)) {
      return failure(id, 'invalid_state', 'Only flywheel disable is available in flywheel mode');
    }
    if (
      (control === 'leds' || control === 'headlights') &&
      (!controls.lightingAvailable || controls.ledsEnabled === null || controls.headlightsEnabled === null)
    ) {
      return failure(id, 'invalid_state', 'Refloat lighting is unavailable');
    }
    const activeFlywheelDisable = control === 'flywheel' && !enabled && controls.flywheelEnabled === true;
    if (
      (control === 'package' || (control === 'flywheel' && !activeFlywheelDisable)) &&
      active.latestSample?.rideState === 'riding'
    ) {
      return failure(id, 'invalid_state', 'The board must be idle for this control');
    }
    const field = refloatControlField(control);
    if (controls[field] === null) return failure(id, 'invalid_state', 'The control state is unavailable');
    if (controls[field] === enabled) return success(id, controls);
    const result = this.completeRefloatAction(id, control, { [field]: enabled });
    if (control === 'flywheel' && 'result' in result) {
      const completed = this.state.activeConnection;
      const summary = completed?.refloatConfiguration;
      if (completed && summary) {
        if (enabled) {
          this.change({
            ...this.state,
            activeConnection: {
              ...completed,
              refloatConfiguration: { ...summary, currentLoaded: false, writable: false, pendingOperation: null },
            },
          });
        } else {
          this.change({
            ...this.state,
            activeConnection: {
              ...completed,
              refloatConfiguration: { ...summary, currentLoaded: true, writable: true, pendingOperation: null },
            },
          });
        }
      }
    }
    return result;
  }

  private clearRefloatFatalError(id: number): Response {
    const active = this.state.activeConnection;
    const controls = active?.refloatControls;
    if (
      !active ||
      active.state !== 'ready' ||
      !controls ||
      controls.status === 'unavailable' ||
      !controls.writable ||
      controls.pendingAction !== null ||
      controls.flywheelEnabled !== false ||
      !controls.fatalErrorClearAvailable ||
      controls.fatalErrorLatched !== true ||
      controls.fatalErrorActive !== false ||
      controls.fatalErrorClearable !== true ||
      active.latestSample?.rideState === 'riding'
    ) {
      return failure(id, 'invalid_state', 'The fatal error is not clearable');
    }
    return this.completeRefloatAction(id, 'clearFatalError', {
      fatalErrorLatched: false,
      fatalErrorClearable: false,
    });
  }

  private shutdownController(id: number): Response {
    const active = this.state.activeConnection;
    const actions = active?.controllerActions;
    if (
      !active ||
      active.state !== 'ready' ||
      !actions?.shutdownAvailable ||
      actions.pendingAction !== null ||
      active.latestSample?.rideState !== 'idle' ||
      active.refloatControls?.pendingAction !== null ||
      active.refloatControls?.flywheelEnabled === true
    ) {
      return failure(id, 'invalid_state', 'Controller shutdown is unavailable');
    }
    this.change({
      ...this.state,
      activeConnection: {
        ...active,
        controllerActions: { shutdownAvailable: false, pendingAction: 'shutdown' },
      },
    });
    if (this.shutdownOutcome === 'disconnect') {
      this.shutdownOutcome = 'no-op';
      this.disconnect('unknown');
      return accepted(id);
    }
    const pending = this.state.activeConnection!;
    this.change({
      ...this.state,
      activeConnection: {
        ...pending,
        controllerActions: { shutdownAvailable: true, pendingAction: null },
      },
    });
    return accepted(id);
  }

  private completeRefloatAction(
    id: number,
    action: RefloatPendingAction,
    confirmed: Partial<RefloatControls>
  ): Response {
    const active = this.state.activeConnection!;
    const controls = active.refloatControls!;
    this.change({
      ...this.state,
      activeConnection: { ...active, refloatControls: { ...controls, pendingAction: action } },
    });
    const pendingActive = this.state.activeConnection!;
    const pendingControls = pendingActive.refloatControls!;
    if (this.refloatTimeoutOnce) {
      this.refloatTimeoutOnce = false;
      const unchanged = { ...pendingControls, pendingAction: null };
      this.change({
        ...this.state,
        activeConnection: { ...pendingActive, refloatControls: unchanged },
      });
      return failure(id, 'unavailable', 'Refloat control confirmation timed out');
    }
    const complete = { ...pendingControls, ...confirmed, pendingAction: null };
    this.change({
      ...this.state,
      activeConnection: { ...pendingActive, refloatControls: complete },
    });
    return success(id, complete);
  }

  private pruneInProgress(): boolean {
    return !!this.operation && !['completed', 'cancelled', 'failed'].includes(this.operation.status);
  }

  appIdle(): boolean {
    return !this.state.activeConnection && !this.state.pausedRide && !this.pruneInProgress();
  }
  appSessionIds(): string[] {
    return this.sessionCatalog.map((s) => s.sessionId);
  }
  appManifest() {
    if (!this.appIdle()) throw new Error('Disconnect and end any paused ride first');
    const { autoConnectSavedDeviceId, ...portable } = this.state.settings;
    void autoConnectSavedDeviceId;
    return structuredClone({
      format: 'float-view-app-transfer',
      version: 1,
      settings: { ...portable, revision: 0, safetyDisclaimerAccepted: false },
      boards: this.state.savedDevices.map((b) => ({
        deviceHistoryId: b.deviceHistoryId,
        name: b.displayName,
        customName: b.customDisplayName,
        profile: this.profiles.get(b.savedDeviceId)?.values ?? {},
      })),
      tunes: [...this.tunes.values()],
      sessions: this.sessionCatalog,
    });
  }
  importAppManifest(
    value: ReturnType<MockBackend['appManifest']> & {
      autoConnectHistoryId?: string | null;
      settings: { autoConnectSavedDeviceId?: string | null };
    },
    applySettings: boolean
  ) {
    if (
      !this.appIdle() ||
      value.format !== 'float-view-app-transfer' ||
      value.version !== 1 ||
      value.boards.length > 50 ||
      value.sessions.length > 10000 ||
      value.tunes.length > 1000
    )
      throw new Error('Invalid app transfer');
    const direction = value.settings.remoteTiltDirectionReversed;
    if (direction !== undefined && typeof direction !== 'boolean') throw new Error('Invalid slider direction');
    const summary = {
      boardsAdded: 0,
      boardsSkipped: 0,
      sessionsAdded: 0,
      sessionsSkipped: 0,
      tunesAdded: 0,
      tunesSkipped: 0,
      settingsImported: applySettings,
    };
    const histories = new Set(value.boards.map((b) => b.deviceHistoryId));
    if (
      value.settings.autoConnectSavedDeviceId != null ||
      (value.autoConnectHistoryId != null && !histories.has(value.autoConnectHistoryId))
    )
      throw new Error('Invalid app transfer');
    if (
      histories.size !== value.boards.length ||
      new Set(value.sessions.map((s) => s.sessionId)).size !== value.sessions.length
    )
      throw new Error('Duplicate identity');
    for (const incoming of value.sessions) {
      const existing = this.sessionCatalog.find((s) => s.sessionId === incoming.sessionId);
      if (
        !histories.has(incoming.deviceHistoryId) ||
        (existing && existing.deviceHistoryId !== incoming.deviceHistoryId)
      )
        throw new Error('Conflicting session board identity');
    }
    const boards = [...this.state.savedDevices];
    for (const b of value.boards) {
      if (boards.some((e) => e.deviceHistoryId === b.deviceHistoryId)) {
        summary.boardsSkipped++;
        continue;
      }
      const savedDeviceId = `saved-${b.deviceHistoryId}`;
      boards.push({
        ...savedBoard,
        savedDeviceId,
        deviceHistoryId: b.deviceHistoryId,
        displayName: b.name,
        customDisplayName: b.customName,
        advertisedName: b.name,
        bluetoothIdentifier: null,
        lastSeenAt: null,
        lastConnectedAt: null,
        summary: emptySummary(),
      });
      this.profiles.set(savedDeviceId, {
        savedDeviceId,
        revision: 0,
        values: structuredClone(b.profile),
        missingFields: [],
      });
      summary.boardsAdded++;
    }
    for (const tune of value.tunes) {
      if (this.tunes.has(tune.tuneId)) summary.tunesSkipped++;
      else {
        this.tunes.set(tune.tuneId, {
          ...structuredClone(tune),
          identity: { ...tune.identity, packageVersion: tunePackageVersion(tune.identity.packageVersion) },
        });
        summary.tunesAdded++;
      }
    }
    for (const incoming of value.sessions) {
      if (this.hasSession(incoming.sessionId)) summary.sessionsSkipped++;
      else {
        this.sessionCatalog.push(structuredClone(incoming));
        summary.sessionsAdded++;
      }
    }
    const settings = applySettings
      ? {
          ...value.settings,
          remoteTiltDirectionReversed: direction ?? false,
          revision: this.state.settings.revision + 1,
          safetyDisclaimerAccepted: this.state.settings.safetyDisclaimerAccepted,
          autoConnectSavedDeviceId: this.state.settings.autoConnectSavedDeviceId,
        }
      : this.state.settings;
    this.autoConnect = 'closed';
    this.change({ ...this.state, savedDevices: boards, settings }, true);
    return summary;
  }

  boardExportSessions(savedDeviceId: string): string[] | null {
    const board = this.state.savedDevices.find((value) => value.savedDeviceId === savedDeviceId);
    if (!board) return null;
    return this.sessionCatalog
      .filter((session) => session.deviceHistoryId === board.deviceHistoryId && session.state !== 'active')
      .map((session) => session.sessionId);
  }

  historyTiming(sessionId: string) {
    const session = this.findSession({ sessionId });
    return {
      ...(this.sessionCadence.get(sessionId) ?? defaultCadence),
      retainedResolutionSeconds: session ? this.pruned.get(session)?.resolution : undefined,
    };
  }

  historyRevision(sessionId: string): number | null {
    const session = this.findSession({ sessionId });
    return session ? (this.pruned.get(session)?.revision ?? 0) : null;
  }

  hasSession(sessionId: string): boolean {
    return Boolean(this.findSession({ sessionId }));
  }

  archiveIdentity(sessionId: string): { deviceHistoryId: string; displayName: string } | null {
    const found = this.findSession({ sessionId });
    return found ? { deviceHistoryId: found.deviceHistoryId, displayName: found.displayName } : null;
  }

  importSession(archive: Uint8Array): string {
    const imported = parseArchiveIdentity(archive);
    const existing = this.sessionCatalog.find((s) => s.sessionId === imported.sessionId);
    if (existing) {
      if (existing.deviceHistoryId !== imported.deviceHistoryId) throw new Error('Conflicting session board identity');
      return existing.sessionId;
    }
    let importedBoard = this.state.savedDevices.find((value) => value.deviceHistoryId === imported.deviceHistoryId);
    if (!importedBoard) {
      importedBoard = {
        appearance: { ...defaultBoardAppearance },
        savedDeviceId: `saved-${imported.deviceHistoryId}`,
        deviceHistoryId: imported.deviceHistoryId,
        revision: 0,
        displayName: imported.displayName,
        customDisplayName: null,
        advertisedName: imported.displayName,
        bluetoothIdentifier: null,
        lastSeenAt: null,
        lastConnectedAt: null,
        profileComplete: false,
        summary: emptySummary(),
      };
      this.state = { ...this.state, savedDevices: [...this.state.savedDevices, importedBoard] };
      this.profiles.set(importedBoard.savedDeviceId, {
        savedDeviceId: importedBoard.savedDeviceId,
        revision: 0,
        values: {},
        missingFields: ['seriesCount', 'parallelCount', 'motor'],
      });
    }
    const sessionId = imported.sessionId;
    const startedAt = new Date().toISOString();
    this.sessionCatalog = [
      {
        ...session,
        sessionId,
        deviceHistoryId: importedBoard.deviceHistoryId,
        displayName: importedBoard.displayName,
        startedAt,
        endedAt: new Date(Date.parse(startedAt) + 149_999_000).toISOString(),
        sampleCount: 150_000,
        eventCount: 2,
        ridingElapsedMs: 134_999_000,
        totalElapsedMs: 149_999_000,
        distanceM: 810_000,
        maxSpeedMps: 10,
        maxDutyCycle: 0.849,
      },
      ...this.sessionCatalog,
    ];
    this.change({ ...this.state, savedDevices: this.refreshSummaries(this.sessionCatalog) }, true);
    return sessionId;
  }

  private sessionList(
    deviceHistoryId: string,
    cursor: unknown,
    limit: number
  ):
    | { value: SessionListPage; error?: undefined }
    | { value?: undefined; error: { code: BackendError['code']; message: string } } {
    const ordered = this.sessionCatalog
      .filter((item) => item.deviceHistoryId === deviceHistoryId)
      .sort(compareSessions);
    let start = 0;
    if (cursor !== undefined && cursor !== null) {
      if (typeof cursor !== 'string' || Buffer.byteLength(cursor, 'utf8') > MAX_SESSION_LIST_CURSOR_BYTES) {
        return { error: { code: 'invalid_request', message: 'Session cursor is invalid' } };
      }
      let decoded: unknown;
      try {
        decoded = JSON.parse(Buffer.from(cursor, 'base64').toString('utf8'));
      } catch {
        return { error: { code: 'invalid_request', message: 'Session cursor is invalid' } };
      }
      const context = asObject(decoded);
      const lastStartedAt = context ? string(context.lastStartedAt) : null;
      const lastSessionId = context ? string(context.lastSessionId) : null;
      if (
        !context ||
        context.version !== 1 ||
        context.query !== 'startedAt.desc.sessionId.desc' ||
        context.deviceHistoryId !== deviceHistoryId ||
        !lastStartedAt ||
        !lastSessionId
      ) {
        return { error: { code: 'invalid_request', message: 'Session cursor is invalid' } };
      }
      if (context.catalogRevision !== this.state.sessionCatalogRevision) {
        return { error: { code: 'conflict', message: 'Session cursor is stale' } };
      }
      start = ordered.findIndex((item) => item.startedAt === lastStartedAt && item.sessionId === lastSessionId) + 1;
      if (start === 0) return { error: { code: 'conflict', message: 'Session cursor no longer matches the catalog' } };
    }
    const items = ordered.slice(start, start + limit);
    const last = items.at(-1);
    const nextCursor =
      start + items.length < ordered.length && last
        ? Buffer.from(
            JSON.stringify({
              version: 1,
              query: 'startedAt.desc.sessionId.desc',
              deviceHistoryId,
              catalogRevision: this.state.sessionCatalogRevision,
              lastStartedAt: last.startedAt,
              lastSessionId: last.sessionId,
            }),
            'utf8'
          ).toString('base64')
        : null;
    return { value: { items, catalogRevision: this.state.sessionCatalogRevision, nextCursor } };
  }

  /** Keep one operation in a real, cancellable phase until cancellation or interruption. */
  holdNextPruneAt(phase: 'running' | 'reclaiming'): void {
    this.heldPrunePhase = phase;
  }

  simulateInterruptedPrune(): void {
    if (
      this.operation?.kind !== 'prune' ||
      this.operation.scope !== 'all' ||
      !['queued', 'running', 'reclaiming'].includes(this.operation.status)
    )
      return;
    this.stopPruneTimer();
    if (!this.nextPruneMember()) {
      this.finishPrune(this.operation, this.operation.status === 'reclaiming');
      return;
    }
    this.operation = { ...this.operation, status: 'awaitingResume' };
    this.change({ ...this.state, sessionOperation: this.operation });
  }

  private startOperation(
    kind: SessionOperationState['kind'],
    sessionId: string | null,
    scope: SessionOperationState['scope'],
    targetResolutionSeconds: number,
    reviewed: number
  ): SessionOperationState {
    const operation: SessionOperationState = {
      operationId: `${kind}-${this.state.revision + 1}`,
      kind,
      status: kind === 'prunePreview' ? 'completed' : 'queued',
      sessionId,
      scope,
      targetResolutionSeconds,
      completedSessions: kind === 'prunePreview' ? reviewed : 0,
      eligibleSessions: kind === 'prune' && scope === 'one' ? 1 : this.pruneMembers.size,
      error: null,
    };
    this.operation = operation;
    this.change({ ...this.state, sessionOperation: operation });
    if (kind === 'prune') {
      this.advancePrune(operation);
    }
    return operation;
  }

  private nextPruneMember() {
    // Membership follows the previewed object, even if an ID is later reused.
    for (const member of this.pruneMembers) {
      if (this.sessionCatalog.includes(member[0])) return member;
      this.pruneMembers.delete(member[0]);
    }
  }

  private advancePrune(operation: SessionOperationState) {
    this.operationTimer = setTimeout(() => {
      this.operationTimer = undefined;
      if (this.operation !== operation) return;
      const member = this.nextPruneMember();
      if (!member) {
        this.finishPrune(operation, false);
        return;
      }
      const commit = operation.status === 'running';
      if (commit) {
        const [item, stored] = member;
        this.pruned.set(item, {
          resolution: operation.targetResolutionSeconds!,
          stored,
          revision: (this.pruned.get(item)?.revision ?? 0) + 1,
        });
        this.pruneMembers.delete(item);
      }
      const status = commit ? 'reclaiming' : 'running';
      const next: SessionOperationState = {
        ...operation,
        status,
        completedSessions: operation.completedSessions + (commit ? 1 : 0),
      };
      this.operation = next;
      this.change({ ...this.state, sessionOperation: next }, commit);
      if (this.operation === next && status !== this.heldPrunePhase) this.advancePrune(next);
    }, 10);
    this.operationTimer.unref?.();
  }

  private finishPrune(operation: SessionOperationState, cleanupPending: boolean) {
    const completed: SessionOperationState = {
      ...operation,
      status: 'completed',
      // A single skipped ride completes its job without committing a prune.
      completedSessions: operation.scope === 'one' ? 1 : operation.completedSessions,
      pruneOutcome: this.pruneOutcome(operation, operation.completedSessions, cleanupPending),
    };
    this.operation = completed;
    this.change({ ...this.state, sessionOperation: completed });
    if (cleanupPending) {
      // Simulate deferred space recovery without restarting the batch or replacing a newer job.
      setTimeout(() => {
        if (this.operation === completed) this.finishPrune(completed, false);
      }, 10).unref?.();
    }
  }

  private pruneOutcome(operation: SessionOperationState, prunedSessions: number, cleanupPending: boolean) {
    return {
      prunedSessions,
      unchangedSessions: Math.max(0, (operation.eligibleSessions ?? 0) - prunedSessions),
      recoveredBytes: null,
      cleanupPending,
      cleanupIncomplete: false,
    };
  }

  private stopPruneTimer() {
    if (this.operationTimer) clearTimeout(this.operationTimer);
    this.operationTimer = undefined;
    this.heldPrunePhase = undefined;
  }

  private cancelOperation(): SessionOperationState {
    const operation = this.operation!;
    if (!this.pruneInProgress()) return operation;
    this.stopPruneTimer();
    const cancelled = {
      ...operation,
      status: 'cancelled' as const,
      pruneOutcome: this.pruneOutcome(operation, operation.completedSessions, operation.status === 'reclaiming'),
    };
    this.operation = cancelled;
    this.change({ ...this.state, sessionOperation: cancelled });
    return cancelled;
  }

  simulateAdvertising(advertising: boolean): void {
    this.advertising = advertising;
    if (advertising) this.simulateDiscovery(discoveredBoard);
  }

  simulateForeground(foreground: boolean): void {
    if (foreground === this.foreground) return;
    this.foreground = foreground;
    if (this.remoteTiltEnabled) this.change(this.state);
    if (!foreground) this.cancelAutoConnect();
    else {
      this.autoConnect = this.state.activeConnection ? 'closed' : 'waiting';
      this.stepAutoConnect();
    }
  }

  /** Fresh scan input; a state read or socket recreation never replays it. */
  simulateDiscovery(device: DiscoveredDevice): void {
    this.change({ ...this.state, discoveredDevices: [device] });
    this.observeAutoConnect(device);
  }

  private cancelAutoConnect(): void {
    this.autoConnect = 'closed';
    if (this.autoConnectTimer) clearTimeout(this.autoConnectTimer);
    this.autoConnectTimer = undefined;
    if (this.state.bluetooth.scanning)
      this.change({ ...this.state, bluetooth: { ...this.state.bluetooth, scanning: false } });
  }

  simulateBluetooth(bluetooth: Partial<AppState['bluetooth']>): void {
    this.change({ ...this.state, bluetooth: { ...this.state.bluetooth, ...bluetooth } });
    this.stepAutoConnect();
  }

  private autoConnectReady(): boolean {
    const bt = this.state.bluetooth;
    return (
      this.state.settings.safetyDisclaimerAccepted &&
      bt.radio === 'powered_on' &&
      ['granted', 'not_required'].includes(bt.scanPermission) &&
      ['granted', 'not_required'].includes(bt.connectPermission) &&
      !this.state.permissions.some(
        (p) =>
          p.permission === 'location' &&
          !p.optional &&
          (p.status !== 'granted' || p.accuracy !== 'precise' || p.servicesEnabled !== true)
      )
    );
  }

  private stepAutoConnect(): void {
    if (!this.foreground || this.state.activeConnection) return;
    if (typeof this.autoConnect === 'number' && Date.now() >= this.autoConnect) {
      this.cancelAutoConnect();
      return;
    }
    if (!this.autoConnectReady()) {
      if (typeof this.autoConnect === 'number' && this.state.bluetooth.scanning)
        this.change({ ...this.state, bluetooth: { ...this.state.bluetooth, scanning: false } });
      return;
    }
    if (!this.state.settings.autoConnectSavedDeviceId || this.autoConnect === 'closed') return;
    if (this.autoConnect === 'waiting') {
      this.autoConnect = Date.now() + 15_000;
      this.autoConnectTimer = setTimeout(() => this.cancelAutoConnect(), 15_000);
      this.autoConnectTimer.unref?.();
    }
    this.change({ ...this.state, bluetooth: { ...this.state.bluetooth, scanning: true } });
    if (this.advertising) this.simulateDiscovery(discoveredBoard);
  }

  private observeAutoConnect(device: DiscoveredDevice): void {
    if (
      typeof this.autoConnect !== 'number' ||
      Date.now() >= this.autoConnect ||
      !this.foreground ||
      !this.autoConnectReady() ||
      this.state.activeConnection
    )
      return;
    const board = this.state.savedDevices.find((b) => b.savedDeviceId === this.state.settings.autoConnectSavedDeviceId);
    if (
      !board?.bluetoothIdentifier ||
      device.savedDeviceId !== board.savedDeviceId ||
      device.deviceId !== discoveredBoard.deviceId
    )
      return;
    this.cancelAutoConnect();
    this.handle({ id: 0, method: 'device.connect', params: { deviceId: device.deviceId, trackingMode: 'saved' } });
  }

  private scheduleDiscoveryExpiry() {
    if (this.discoveryExpiryTimer) clearTimeout(this.discoveryExpiryTimer);
    this.discoveryExpiryTimer = setTimeout(() => {
      this.discoveryExpiryTimer = undefined;
      if (!this.state.discoveredDevices.length) return;
      this.change({ ...this.state, discoveredDevices: [] });
    }, 120_000);
    this.discoveryExpiryTimer.unref();
  }

  private change(next: AppState, catalogChanged = false) {
    const active = next.activeConnection;
    const previous = this.state.activeConnection;
    if (this.remoteTiltEnabled) {
      const controls = active?.refloatControls;
      if (active && controls) {
        const idle = this.remoteTiltBlocked === 'configurationRequired' || this.remoteTiltBlocked === 'notBalancing';
        const sample =
          idle && active.latestSample
            ? {
                ...active.latestSample,
                rideState: 'idle' as const,
                packageState: 'ready' as const,
                footpadState: 'none' as const,
              }
            : active.latestSample;
        const remoteTilt =
          active.state !== 'ready' || !this.foreground || !controls.writable
            ? 'unavailable'
            : (this.remoteTiltBlocked ??
              (sample?.rideState !== 'riding' || sample.packageMode !== 'normal' || controls.packageEnabled !== true
                ? 'notBalancing'
                : 'ready'));
        next = {
          ...next,
          activeConnection: { ...active, latestSample: sample, refloatControls: { ...controls, remoteTilt } },
        };
        if (
          (remoteTilt !== 'ready' && remoteTilt !== 'waitingForTelemetry') ||
          active.deviceId !== previous?.deviceId ||
          JSON.stringify(active.controllerConnection) !== JSON.stringify(previous.controllerConnection)
        ) {
          this.remoteTilt = null;
        }
      } else {
        this.remoteTilt = null;
      }
    }
    if (
      active?.state === 'ready' &&
      (previous?.state !== 'ready' ||
        previous.activeSession?.sessionId !== active.activeSession?.sessionId ||
        JSON.stringify(previous.controllerConnection) !== JSON.stringify(active.controllerConnection))
    )
      this.captureConnectionContext(active, previous?.state !== 'ready');
    if (
      active?.state === 'ready' &&
      active.refloatConfiguration?.currentLoaded &&
      (!previous?.refloatConfiguration?.currentLoaded ||
        previous.state !== 'ready' ||
        previous.activeSession?.sessionId !== active.activeSession?.sessionId)
    )
      this.captureTune(active);
    const estimate = this.battery.update(
      next.activeConnection,
      this.profiles.get(next.activeConnection?.savedDeviceId ?? '')
    );
    if (next.activeConnection)
      next = {
        ...next,
        activeConnection: {
          ...next.activeConnection,
          batteryEstimate: estimate,
          bmsHighCell: highCell(next.activeConnection, estimate),
          latestLocation:
            next.activeConnection.latestLocation &&
            (!next.settings.locationRecordingEnabled ||
              !['authorized', 'foregroundOnly'].includes(next.location.status) ||
              next.activeConnection.state !== 'ready' ||
              next.activeConnection.latestSample?.rideState !== 'riding')
              ? { ...next.activeConnection.latestLocation, altitudeM: null }
              : next.activeConnection.latestLocation,
          liveWidgetSlots:
            next.activeConnection.trackingMode === 'saved'
              ? ((this.profiles.get(next.activeConnection.savedDeviceId ?? '')?.values.liveWidgetSlots as
                  | LiveWidgetSlots
                  | undefined) ?? [...defaultLiveWidgetSlots])
              : next.settings.liveWidgetSlots,
        },
      };
    const updatedActive = next.activeConnection;
    if (updatedActive?.refloatConfiguration) {
      next = {
        ...next,
        activeConnection: {
          ...updatedActive,
          refloatControls:
            updatedActive.refloatSupport?.mode === 'limited' && updatedActive.refloatControls
              ? {
                  ...updatedActive.refloatControls,
                  flywheelEnabled: updatedActive.latestSample?.packageMode === 'normal' ? false : null,
                  lightingWritable:
                    updatedActive.firmware?.accessMode === 'readWrite' &&
                    updatedActive.latestSample?.packageMode === 'normal',
                }
              : updatedActive.refloatControls,
          latestSample:
            updatedActive.refloatSupport?.mode === 'limited' && updatedActive.latestSample
              ? {
                  ...updatedActive.latestSample,
                  alertReason: null,
                  firmwareFault: null,
                  imuTimeoutActive: this.limitedFixtureWritable
                    ? (updatedActive.latestSample.imuTimeoutActive ?? false)
                    : null,
                  fatalErrorLatched: null,
                  lastFirmwareFault: null,
                  faultHistory: [],
                  imuTimeoutHistory: [],
                }
              : updatedActive.latestSample,
          refloatConfiguration: {
            ...updatedActive.refloatConfiguration,
            writeBlockReason: configurationWriteBlockReason(updatedActive),
            tuneApplySupported:
              updatedActive.refloatConfiguration.availability === 'ready' &&
              updatedActive.state === 'ready' &&
              updatedActive.firmware?.accessMode === 'readWrite' &&
              (updatedActive.refloatSupport?.mode === 'verified' || this.limitedFixtureAccess === 'tune'),
            ridingTuneApplySupported:
              updatedActive.refloatConfiguration.availability === 'ready' &&
              updatedActive.state === 'ready' &&
              updatedActive.firmware?.accessMode === 'readWrite' &&
              updatedActive.refloatSupport?.mode === 'verified' &&
              supportsRidingTuneApply(updatedActive.refloatConfiguration.packageVersion),
          },
        },
      };
    }
    if (!active || active.state !== 'ready' || active.deviceId !== previous?.deviceId) {
      this.calibrationDeadline = null;
      next = {
        ...next,
        speedCalibration: { ...emptySpeedCalibration, currentDiameterMm: this.calibrationWritable ? 280 : null },
      };
    } else {
      let c = next.speedCalibration;
      if (
        ['collecting', 'refining'].includes(c.status) &&
        this.calibrationDeadline !== null &&
        Date.now() >= this.calibrationDeadline
      ) {
        c = { ...c, status: c.recommendedDiameterMm === null ? 'insufficient' : 'ready' };
        if (c.status === 'ready') this.diagnostics.recordCalibrationComplete();
        else this.diagnostics.recordCalibrationFailure();
      }
      if (!['collecting', 'refining'].includes(c.status)) this.calibrationDeadline = null;
      const reason =
        c.status === 'applied'
          ? 'applied'
          : !this.calibrationWritable || active.refloatSupport?.mode === 'limited'
            ? 'unsupportedSetup'
            : active.latestSample?.rideState !== 'idle'
              ? 'stopRiding'
              : c.status !== 'ready' || c.recommendedDiameterMm === null
                ? 'notReady'
                : null;
      next = { ...next, speedCalibration: { ...c, applyAvailable: reason === null, applyBlockReason: reason } };
    }
    const sample = next.activeConnection?.latestSample;
    if (next.activeConnection?.activeSession && sample && sample.sequence !== previous?.latestSample?.sequence) {
      this.observedRiding ||= sample.rideState === 'riding';
      this.recordedFault ||=
        sample.firmwareFault !== null ||
        sample.stopCondition === 'imuTimeout' ||
        sample.fatalErrorLatched === true ||
        sample.faultHistory.length > 0 ||
        sample.imuTimeoutHistory.length > 0;
    }
    this.state = {
      ...next,
      savedDevices: catalogChanged ? this.refreshSummaries(this.sessionCatalog, next.savedDevices) : next.savedDevices,
      revision: this.state.revision + 1,
      sessionCatalogRevision: catalogChanged
        ? this.state.sessionCatalogRevision + 1
        : this.state.sessionCatalogRevision,
    };
    this.publish({ event: 'state.changed', data: this.state });
  }

  private refreshSummaries(catalog: SessionSummary[], savedDevices = this.state.savedDevices) {
    return savedDevices.map((device) => {
      const sessions = catalog.filter((item) => item.deviceHistoryId === device.deviceHistoryId);
      const distances = sessions
        .map((item) => item.distanceM)
        .filter((value): value is number => typeof value === 'number');
      return {
        ...device,
        summary: {
          sessionCount: sessions.length,
          totalStorageBytes: sessions.reduce((total, item) => total + 4096 + item.sampleCount * 256, 0),
          totalRidingElapsedMs: sessions.reduce((total, item) => total + item.ridingElapsedMs, 0),
          totalDistanceM: distances.length ? distances.reduce((total, value) => total + value, 0) : null,
          mostRecentSessionAt: sessions.slice().sort(compareSessions)[0]?.startedAt ?? null,
        },
      };
    });
  }
}

function success(id: number, result: unknown): Response {
  return { id, result };
}

function accepted(id: number): Response {
  return success(id, { accepted: true });
}

function failure(id: number, code: BackendError['code'], message: string): Response {
  return { id, error: { code, message } };
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function string(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function validRefloatIdentity(value: unknown): RefloatConfigurationIdentity | null {
  const identity = asObject(value);
  if (
    !identity ||
    identity.packageName !== 'refloat' ||
    typeof identity.packageVersion !== 'string' ||
    typeof identity.schemaFingerprint !== 'string' ||
    !/^[0-9a-f]{64}$/.test(identity.schemaFingerprint) ||
    integer(identity.wireSignature) === null ||
    Number(identity.wireSignature) < 0 ||
    Number(identity.wireSignature) > 0xffff_ffff
  )
    return null;
  return identity as unknown as RefloatConfigurationIdentity;
}

function sameRefloatIdentity(left: RefloatConfigurationIdentity, right: RefloatConfigurationIdentity): boolean {
  return (
    left.packageName === right.packageName &&
    left.packageVersion === right.packageVersion &&
    left.schemaFingerprint === right.schemaFingerprint &&
    left.wireSignature === right.wireSignature
  );
}

function validRefloatValuesFor(fields: RefloatConfigurationField[], value: Record<string, unknown>): boolean {
  const expected = fields.map((field) => field.name).sort();
  if (Object.keys(value).sort().join('\0') !== expected.join('\0')) return false;
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > MAX_REFLOAT_CONFIGURATION_JSON_BYTES) return false;
  return fields.every((field) => {
    const typed = asObject(value[field.name]);
    if (!typed || Object.keys(typed).sort().join(',') !== 'type,value') return false;
    switch (field.type) {
      case 'double':
        return (
          typed.type === 'double' &&
          typeof typed.value === 'number' &&
          Number.isFinite(typed.value) &&
          typed.value >= (field.minimum ?? -Infinity) &&
          typed.value <= (field.maximum ?? Infinity)
        );
      case 'integer':
      case 'enum':
      case 'bitfield':
        return typed.type === 'integer' && Number.isSafeInteger(typed.value);
      case 'boolean':
        return typed.type === 'boolean' && typeof typed.value === 'boolean';
      case 'string':
        return (
          typed.type === 'string' && typeof typed.value === 'string' && Buffer.byteLength(typed.value, 'utf8') <= 4_096
        );
    }
  });
}

function validRefloatTuneValues(value: Record<string, unknown>): boolean {
  return validRefloatValuesFor(
    refloatFields.filter((field) => field.tunable),
    value
  );
}

function boundedText(value: unknown, maximumBytes: number, nullable: boolean): string | null | undefined {
  if (nullable && value === null) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || Buffer.byteLength(trimmed, 'utf8') > maximumBytes) return nullable ? undefined : null;
  return trimmed;
}

function encodeRefloatPageCursor(page: number): string {
  return Buffer.from(JSON.stringify({ page, fingerprint: refloatIdentity.schemaFingerprint }), 'utf8').toString(
    'base64'
  );
}

function decodeRefloatPageCursor(value: unknown): number | null {
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > MAX_REFLOAT_CONFIGURATION_CURSOR_BYTES)
    return null;
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64').toString('utf8')) as Record<string, unknown>;
    return decoded.fingerprint === refloatIdentity.schemaFingerprint && Number.isInteger(decoded.page)
      ? Number(decoded.page)
      : null;
  } catch {
    return null;
  }
}

function encodeTuneCursor(offset: number, identity: RefloatConfigurationIdentity | null): string {
  return Buffer.from(JSON.stringify({ offset, identity }), 'utf8').toString('base64');
}

function decodeTuneCursor(value: unknown, identity: RefloatConfigurationIdentity | null): number | null {
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > MAX_REFLOAT_TUNE_CURSOR_BYTES) return null;
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64').toString('utf8')) as Record<string, unknown>;
    return (identity === null
      ? decoded.identity === null
      : !!validRefloatIdentity(decoded.identity) &&
        sameRefloatTuneIdentity(decoded.identity as RefloatConfigurationIdentity, identity)) &&
      Number.isInteger(decoded.offset) &&
      Number(decoded.offset) >= 0
      ? Number(decoded.offset)
      : null;
  } catch {
    return null;
  }
}

function isRefloatControl(value: unknown): value is RefloatControl {
  return value === 'package' || value === 'flywheel' || value === 'leds' || value === 'headlights';
}

function refloatControlField(
  control: RefloatControl
): 'packageEnabled' | 'flywheelEnabled' | 'ledsEnabled' | 'headlightsEnabled' {
  switch (control) {
    case 'package':
      return 'packageEnabled';
    case 'flywheel':
      return 'flywheelEnabled';
    case 'leds':
      return 'ledsEnabled';
    case 'headlights':
      return 'headlightsEnabled';
  }
}

function shutdownAvailable(active: ActiveConnection): boolean {
  return (
    active.state === 'ready' &&
    active.refloatSupport?.mode !== 'limited' &&
    active.firmware?.accessMode === 'readWrite' &&
    ['6.05', '6.06', '7.00'].includes(active.firmware.vescVersion) &&
    active.latestSample?.rideState === 'idle' &&
    active.refloatControls?.flywheelEnabled !== true &&
    active.refloatControls?.pendingAction === null &&
    active.controllerActions.pendingAction === null
  );
}

function validBmsConnection(value: BmsState['connection']): boolean {
  return (
    value === null ||
    value.kind === 'direct' ||
    (value.kind === 'can' && Number.isInteger(value.canId) && value.canId >= 0 && value.canId <= 253)
  );
}

function compareBmsCandidates(left: BmsCandidate, right: BmsCandidate): number {
  const leftId = left.connection.kind === 'can' ? left.connection.canId : -1;
  const rightId = right.connection.kind === 'can' ? right.connection.canId : -1;
  return leftId - rightId;
}

function validBmsState(value: BmsState): boolean {
  if (value.ennoid !== undefined && (value.ennoid !== true || !value.connection)) return false;
  if (!validBmsConnection(value.connection) || value.candidates.length > 16) return false;
  if (value.candidates.some((candidate) => !validBmsConnection(candidate.connection))) return false;
  const snapshot = value.latestSnapshot;
  if (snapshot) {
    if (
      snapshot.cellVoltagesV.length > 50 ||
      snapshot.balancing.length !== snapshot.cellVoltagesV.length ||
      snapshot.temperaturesC.length > 50 ||
      !Number.isFinite(snapshot.highestCircuitryTemperatureC) ||
      (snapshot.status !== null && new TextEncoder().encode(snapshot.status).length > 40) ||
      !Number.isInteger(snapshot.reportedCanId) ||
      snapshot.reportedCanId < 0 ||
      snapshot.reportedCanId > 253
    )
      return false;
    const numbers = Object.entries(snapshot)
      .filter(
        ([key, item]) =>
          !['observedAt', 'balancing', 'status', 'dataVersion'].includes(key) &&
          !(item === null && (key === 'icTemperatureC' || key === 'pressurePa' || key === 'stateOfHealth'))
      )
      .flatMap(([, item]) => (Array.isArray(item) ? item : [item]));
    if (numbers.some((item) => typeof item !== 'number' || !Number.isFinite(item))) return false;
  }
  switch (value.status) {
    case 'not_found':
      return value.connection === null && value.candidates.length === 0 && snapshot === null;
    case 'attached':
      return value.connection !== null && value.candidates.length === 0 && snapshot !== null;
    case 'unsupported':
      return (
        value.connection === null &&
        snapshot === null &&
        value.candidates.length > 0 &&
        value.candidates.every(
          ({ connection }, index, all) =>
            connection.kind === 'can' && (index === 0 || compareBmsCandidates(all[index - 1]!, all[index]!) < 0)
        )
      );
    case 'ambiguous':
      return value.connection === null && value.candidates.length >= 2 && snapshot === null;
    case 'discovering':
    case 'unavailable':
      return true;
  }
}

function compareSessions(left: SessionSummary, right: SessionSummary): number {
  const startedAt = right.startedAt.localeCompare(left.startedAt);
  return startedAt || right.sessionId.localeCompare(left.sessionId);
}

function emptySummary(): BoardHistorySummary {
  return {
    sessionCount: 0,
    totalRidingElapsedMs: 0,
    totalDistanceM: null,
    mostRecentSessionAt: null,
    totalStorageBytes: 0,
  };
}

function parseArchiveIdentity(archive: Uint8Array): {
  sessionId: string;
  deviceHistoryId: string;
  displayName: string;
} {
  try {
    const text = new TextDecoder().decode(archive);
    const value = JSON.parse(text) as { sessionId?: unknown; deviceHistoryId?: unknown; displayName?: unknown };
    if (
      typeof value.sessionId !== 'string' ||
      !/^[A-Za-z0-9-]{1,128}$/.test(value.sessionId) ||
      typeof value.deviceHistoryId !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value.deviceHistoryId)
    ) {
      throw new Error('Session archive is missing a valid board identity');
    }
    return {
      sessionId: value.sessionId,
      deviceHistoryId: value.deviceHistoryId,
      displayName:
        typeof value.displayName === 'string' && value.displayName.trim()
          ? value.displayName.trim().slice(0, 128)
          : 'Imported board',
    };
  } catch {
    throw new Error('Session archive is missing a valid board identity');
  }
}

function configurationWriteBlockReason(active: ActiveConnection): RefloatConfigurationWriteBlockReason | null {
  const summary = active.refloatConfiguration!;
  if (active.state !== 'ready') return 'reconnecting';
  if (summary.availability === 'loading' || summary.availability === 'deferred') return 'loading';
  if (summary.availability !== 'ready') return 'unavailable';
  if (active.refloatSupport?.mode === 'limited' && !active.refloatControls?.imuTimeoutAvailable)
    return 'unverifiedFirmware';
  if (active.firmware?.accessMode !== 'readWrite') return 'readOnly';
  if (
    summary.pendingOperation !== null ||
    active.refloatControls?.pendingAction != null ||
    active.controllerActions.pendingAction !== null
  )
    return 'busy';
  const sample = active.latestSample;
  if (active.refloatControls?.flywheelEnabled || sample?.packageMode === 'flywheel') return 'flywheel';
  if (active.refloatControls?.imuTimeoutAvailable) {
    if (sample?.imuTimeoutActive === true) return 'imuTimeoutActive';
    if (sample?.imuTimeoutActive !== false) return 'imuTimeoutUnconfirmed';
  }
  if (!sample || sample.rideState === 'unknown' || !sample.packageState || !sample.packageMode) return 'stateUnknown';
  if (sample.rideState === 'riding') return 'riding';
  if (sample.rideState !== 'idle' || sample.packageState !== 'ready') return 'packageNotReady';
  if (sample.packageMode !== 'normal') return 'modeNotNormal';
  if (!summary.currentLoaded) return 'currentRequired';
  return null;
}
