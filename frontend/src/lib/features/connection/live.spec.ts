import { lightingBox, lightingMenuActions } from './lighting';
import { emptyEstimate } from '../../../../backend-mock/battery';
import { describe, expect, it } from 'vitest';
import type { ActiveConnection } from '$lib/backend/contract';
import {
  fatalErrorClearUnavailableReason,
  controllerShutdownConfirmation,
  controllerShutdownDisabled,
  controllerRouteDescription,
  flywheelDisableUnavailable,
  flywheelOverlayVisible,
  firmwareAccessDescription,
  readingsAreDimmed,
  refloatControlConfirmation,
  refloatConfigurationWriteUnavailableReason,
  refloatMenuActions,
  shouldConfirmDisconnect,
  sortedControllerCandidates,
} from './live';

const refloatControls = {
  status: 'ready' as const,
  writable: true,
  packageEnabled: true,
  flywheelEnabled: false,
  lightingAvailable: true,
  lightingWritable: true,
  ledsEnabled: true,
  headlightsEnabled: false,
  fatalErrorClearAvailable: true,
  imuTimeoutAvailable: false,
  fatalErrorLatched: true,
  fatalErrorActive: false,
  fatalErrorClearable: true,
  pendingAction: null,
};

const connection = (state: ActiveConnection['state']): ActiveConnection => ({
  deviceId: 'board',
  deviceKind: 'board',
  name: 'Board',
  displayName: 'Board',
  state,
  trackingMode: 'guest',
  firmware: null,
  savedDeviceId: null,
  transportFirmware: null,
  controllerConnection: null,
  controllerCandidates: [],
  connectionIssue: null,
  connectionWarning: null,
  bms: { status: 'discovering', connection: null, candidates: [], latestSnapshot: null },
  refloatControls: null,
  refloatSupport: null,
  bmsConfiguration: null,
  refloatConfiguration: null,
  controllerActions: { shutdownAvailable: false, pendingAction: null },
  activeSession: null,
  latestSample: null,
  batteryWarning: null,
  bmsHighCell: null,
  batteryEstimate: emptyEstimate(),
  liveWidgetSlots: ['empty', 'powerW', 'elapsedMs', 'odometerM', 'distanceM'],
  latestLocation: null,
  currentLimits: null,
});

describe('live board behavior', () => {
  it('offers lighting menu switches using confirmed state and shared availability gates', () => {
    const ready = connection('ready');
    expect(lightingMenuActions(ready)).toEqual([]);
    ready.refloatControls = { ...refloatControls };
    expect(lightingMenuActions(ready)).toMatchObject([
      { control: 'leds', label: 'LEDs', checked: true, disabled: false, pending: false },
      { control: 'headlights', label: 'Headlights', checked: false, disabled: false, pending: false },
    ]);
    ready.refloatControls.pendingAction = 'leds';
    expect(lightingMenuActions(ready)).toMatchObject([
      { checked: true, disabled: true, pending: true },
      { checked: false, disabled: true, pending: false },
    ]);
    ready.refloatControls = { ...refloatControls, headlightsEnabled: null };
    expect(lightingMenuActions(ready)[1]).toMatchObject({ checked: null, disabled: true, status: 'Unknown' });
    ready.state = 'reconnecting';
    expect(lightingMenuActions(ready).every((action) => action.disabled)).toBe(true);
    ready.refloatControls.lightingAvailable = false;
    expect(lightingMenuActions(ready)).toEqual([]);
    ready.refloatControls = { ...refloatControls, status: 'unavailable' };
    expect(lightingMenuActions(ready)).toEqual([]);
  });

  it('enables confirmed controls while schema, lighting, or fatal state is still loading', () => {
    const ready = connection('ready');
    ready.refloatConfiguration = { availability: 'loading' } as ActiveConnection['refloatConfiguration'];
    ready.latestSample = { rideState: 'idle', packageState: 'ready' } as ActiveConnection['latestSample'];
    ready.refloatControls = {
      ...refloatControls,
      status: 'loading',
      ledsEnabled: null,
      headlightsEnabled: null,
      fatalErrorLatched: null,
      fatalErrorActive: null,
      fatalErrorClearable: null,
    };
    expect(refloatMenuActions(ready).every((action) => !action.disabled)).toBe(true);
    expect(lightingMenuActions(ready).every((action) => action.disabled)).toBe(true);
    expect(fatalErrorClearUnavailableReason(ready)).toContain('confirm');
    ready.refloatControls.ledsEnabled = true;
    ready.refloatControls.headlightsEnabled = false;
    expect(lightingMenuActions(ready).every((action) => !action.disabled)).toBe(true);
    ready.refloatControls.flywheelEnabled = null;
    expect(refloatMenuActions(ready).every((action) => action.disabled)).toBe(true);
    expect(lightingMenuActions(ready).every((action) => action.disabled)).toBe(true);
    ready.refloatControls.flywheelEnabled = true;
    expect(flywheelDisableUnavailable(ready)).toBe(false);
  });

  it('dims retained readings for every state except ready', () => {
    expect(readingsAreDimmed(connection('ready'))).toBe(false);
    expect(readingsAreDimmed(connection('reconnecting'))).toBe(true);
    expect(readingsAreDimmed(connection('disconnecting'))).toBe(true);
  });

  it('skips confirmation only for an exactly idle latest sample', () => {
    expect(shouldConfirmDisconnect('idle')).toBe(false);
    expect(shouldConfirmDisconnect('riding')).toBe(true);
    expect(shouldConfirmDisconnect('unknown')).toBe(true);
    expect(shouldConfirmDisconnect(undefined)).toBe(true);
  });

  it('describes direct and CAN routes without exposing private identity', () => {
    expect(controllerRouteDescription({ kind: 'direct' })).toBe('Direct Bluetooth');
    expect(controllerRouteDescription({ kind: 'can', canId: 42 })).toBe('CAN 42');
    expect(controllerRouteDescription(null)).toBe('Detecting…');
  });

  it('labels recognised firmware as read/write', () => {
    expect(
      firmwareAccessDescription({
        vescVersion: '7.00',
        packageName: 'refloat',
        packageVersion: '1.2.3',
        accessMode: 'readWrite',
        supported: true,
      })
    ).toBe('Read/write');
  });

  it('labels compatibility-restricted firmware as read-only', () => {
    expect(
      firmwareAccessDescription({
        vescVersion: '7.00',
        packageName: 'refloat',
        packageVersion: '1.2.3',
        hardwareName: 'THOR300',
        accessMode: 'readOnly',
        supported: true,
      })
    ).toBe('Read-only');
  });

  it('sorts supported and unsupported candidates by CAN ID without hiding either', () => {
    const candidates = sortedControllerCandidates([
      {
        canId: 42,
        hardwareName: 'THOR300',
        firmwareName: 'Refloat',
        vescVersion: '6.06',
        vescSupported: true,
      },
      {
        canId: 7,
        hardwareName: 'Older controller',
        firmwareName: null,
        vescVersion: '5.03',
        vescSupported: false,
      },
    ]);
    expect(candidates.map(({ canId, vescSupported }) => [canId, vescSupported])).toEqual([
      [7, false],
      [42, true],
    ]);
  });

  it('explains clear availability without offering clear in the Refloat menu', () => {
    const ready = connection('ready');
    ready.refloatControls = { ...refloatControls };
    ready.latestSample = { rideState: 'idle', packageState: 'ready' } as ActiveConnection['latestSample'];
    expect(fatalErrorClearUnavailableReason(ready)).toBeNull();
    expect(refloatMenuActions(ready).some((item) => item.label === 'Clear fatal error')).toBe(false);
    ready.refloatControls.fatalErrorActive = true;
    expect(fatalErrorClearUnavailableReason(ready)).toContain('still active');
    ready.refloatControls = { ...refloatControls, fatalErrorClearAvailable: false };
    expect(fatalErrorClearUnavailableReason(ready)).toContain('power cycle');
    ready.refloatControls = { ...refloatControls, writable: false, lightingWritable: false };
    expect(fatalErrorClearUnavailableReason(ready)).toContain('read-only');
    ready.refloatControls = { ...refloatControls, pendingAction: 'clearFatalError' };
    expect(fatalErrorClearUnavailableReason(ready)).toContain('operation');
    ready.refloatControls = { ...refloatControls, fatalErrorClearable: null };
    expect(fatalErrorClearUnavailableReason(ready)).toContain('confirm');
    ready.state = 'reconnecting';
    expect(fatalErrorClearUnavailableReason(ready)).toContain('Reconnect');
  });

  it('derives ready, riding, read-only, reconnecting, lighting, fatal, and pending menu gates', () => {
    const ready = connection('ready');
    ready.refloatControls = { ...refloatControls };
    ready.latestSample = { rideState: 'idle', packageState: 'ready' } as ActiveConnection['latestSample'];
    expect(refloatMenuActions(ready).map((item) => [item.label, item.disabled])).toEqual([
      ['Disable Refloat…', false],
      ['Enable flywheel…', false],
    ]);

    ready.latestSample = { rideState: 'riding', packageState: 'running' } as ActiveConnection['latestSample'];
    const riding = refloatMenuActions(ready);
    expect(lightingBox(ready, 'leds').disabled).toBe(false);
    expect(riding.find((item) => item.label === 'Disable Refloat…')?.disabled).toBe(true);
    expect(fatalErrorClearUnavailableReason(ready)).toContain('idle');

    ready.refloatControls = { ...refloatControls, writable: false, lightingWritable: false };
    expect(lightingBox(ready, 'leds').disabled).toBe(true);
    expect(refloatMenuActions(ready).every((item) => item.disabled)).toBe(true);
    ready.refloatControls = { ...refloatControls };
    ready.state = 'reconnecting';
    expect(lightingBox(ready, 'headlights').disabled).toBe(true);
    expect(refloatMenuActions(ready).every((item) => item.disabled)).toBe(true);

    ready.state = 'ready';
    ready.latestSample = { rideState: 'idle', packageState: 'ready' } as ActiveConnection['latestSample'];
    ready.refloatControls = {
      ...refloatControls,
      lightingAvailable: false,
      lightingWritable: false,
      fatalErrorActive: true,
      fatalErrorClearable: false,
      pendingAction: 'package',
    };
    expect(lightingBox(ready, 'leds')).toMatchObject({ checked: null, disabled: true, status: 'Unavailable' });
    const unavailable = refloatMenuActions(ready);
    expect(unavailable.some((item) => item.label.startsWith('LEDs'))).toBe(false);
    expect(fatalErrorClearUnavailableReason(ready)).toContain('still active');
    expect(unavailable.every((item) => item.disabled)).toBe(true);
  });

  it('only permits persistent Refloat writes from an idle, ready board regardless of footpad contact', () => {
    const ready = connection('ready');
    ready.refloatControls = { ...refloatControls };
    ready.refloatConfiguration = {
      availability: 'ready',
      writeBlockReason: null,
      tuneApplySupported: true,
      ridingTuneApplySupported: true,
      writable: true,
      packageVersion: '1.2.3',
      schemaFingerprint: 'a'.repeat(64),
      wireSignature: 123,
      currentLoaded: true,
      defaultLoaded: false,
      pendingOperation: null,
    };
    ready.latestSample = {
      rideState: 'idle',
      footpadState: 'none',
      packageState: 'ready',
      packageMode: 'normal',
    } as ActiveConnection['latestSample'];

    const editorOnly = { ...ready.refloatConfiguration, tuneApplySupported: false, ridingTuneApplySupported: false };
    expect(refloatConfigurationWriteUnavailableReason(ready, editorOnly)).toBeNull();
    expect(refloatConfigurationWriteUnavailableReason(ready, editorOnly, 'applyTune')).toContain(
      'Edit individual settings'
    );
    expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration)).toBeNull();

    ready.latestSample = { ...ready.latestSample, rideState: 'riding' } as ActiveConnection['latestSample'];
    expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration)).toContain('Disengage');

    ready.latestSample = {
      ...ready.latestSample,
      rideState: 'idle',
      footpadState: 'both',
    } as ActiveConnection['latestSample'];
    for (const footpadState of ['none', 'left', 'right', 'both', 'unknown'] as const) {
      ready.latestSample = { ...ready.latestSample!, footpadState };
      expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration)).toBeNull();
      expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration, 'applyTune')).toBeNull();
    }

    ready.latestSample = {
      ...ready.latestSample,
      footpadState: 'none',
      packageState: 'running',
    } as ActiveConnection['latestSample'];
    expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration)).toContain(
      'ready in normal mode'
    );

    ready.refloatConfiguration.pendingOperation = 'applyTune';
    expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration)).toContain('operation');
  });

  it.each([
    '1.0.0',
    '1.0.1',
    '1.1.0',
    '1.1.1',
    '1.1.2',
    '1.2.0',
    '1.2.1',
    '1.2.2',
    '1.2.3',
    '1.3.0',
    '1.3.1',
    '1.3.2',
    '1.2.255',
    null,
  ])('gates riding Tune application for Refloat %s without relaxing general writes', (packageVersion) => {
    const ready = connection('ready');
    ready.refloatControls = { ...refloatControls };
    ready.refloatConfiguration = {
      availability: 'ready',
      writeBlockReason: null,
      tuneApplySupported: true,
      ridingTuneApplySupported: packageVersion !== null && !packageVersion.startsWith('1.0.'),
      writable: true,
      packageVersion,
      schemaFingerprint: 'a'.repeat(64),
      wireSignature: 123,
      currentLoaded: true,
      defaultLoaded: false,
      pendingOperation: null,
    };
    ready.latestSample = {
      rideState: 'riding',
      footpadState: 'both',
      packageState: 'running',
      packageMode: 'normal',
      imuTimeoutActive: packageVersion === '1.3.1-beta2' ? false : null,
    } as ActiveConnection['latestSample'];
    const modern = packageVersion !== null && !packageVersion.startsWith('1.0.');
    const reason = () => refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration, 'applyTune');
    expect(reason() === null).toBe(modern);
    expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration)).toContain('Disengage');
    ready.latestSample = { ...ready.latestSample!, packageMode: 'flywheel' };
    expect(reason()).not.toBeNull();
    ready.latestSample = { ...ready.latestSample!, packageMode: 'normal', rideState: 'unknown' };
    expect(reason()).not.toBeNull();
    ready.latestSample = { ...ready.latestSample!, rideState: 'riding' };
    ready.refloatConfiguration.pendingOperation = 'write';
    expect(reason()).toContain('operation');
    ready.refloatConfiguration.pendingOperation = null;
    ready.refloatConfiguration.writable = false;
    expect(reason()).toContain('unavailable');
  });

  it('keeps confirmed lighting state and stable labels during pending and unknown states', () => {
    const ready = connection('ready');
    ready.latestSample = { rideState: 'idle', packageState: 'ready' } as ActiveConnection['latestSample'];
    ready.refloatControls = { ...refloatControls, pendingAction: 'leds' };
    expect(lightingBox(ready, 'leds')).toMatchObject({
      checked: true,
      pending: true,
      disabled: true,
    });
    ready.refloatControls = { ...refloatControls, ledsEnabled: null, headlightsEnabled: false };
    expect(lightingBox(ready, 'leds')).toMatchObject({
      checked: null,
      disabled: true,
    });
    // Lighting writes encode both switches, so both states must be confirmed.
    expect(lightingBox(ready, 'headlights')).toMatchObject({
      checked: false,
      disabled: true,
    });
    ready.refloatControls.packageEnabled = false;
    expect(refloatMenuActions(ready)[0]).toMatchObject({ label: 'Enable Refloat', enabled: true });
  });

  it('moves flywheel disable out of the menu while flywheel mode is active', () => {
    const ready = connection('ready');
    ready.refloatControls = { ...refloatControls, flywheelEnabled: true };
    ready.latestSample = {
      rideState: 'idle',
      packageState: 'ready',
      packageMode: 'flywheel',
    } as ActiveConnection['latestSample'];
    expect(lightingBox(ready, 'leds').disabled).toBe(true);
    expect(refloatMenuActions(ready)).toEqual([]);
    expect(flywheelOverlayVisible(ready)).toBe(true);
    expect(flywheelDisableUnavailable(ready)).toBe(false);

    ready.latestSample = { ...ready.latestSample, rideState: 'riding' } as ActiveConnection['latestSample'];
    expect(flywheelDisableUnavailable(ready)).toBe(false);

    ready.refloatControls = { ...ready.refloatControls, pendingAction: 'flywheel' };
    expect(flywheelOverlayVisible(ready)).toBe(true);
    expect(flywheelDisableUnavailable(ready)).toBe(true);

    ready.refloatControls = { ...ready.refloatControls, flywheelEnabled: false, pendingAction: null };
    expect(flywheelOverlayVisible(ready)).toBe(false);
  });

  it('requires contextual confirmation only for package disable and flywheel enable', () => {
    expect(refloatControlConfirmation('package', false)).toMatchObject({
      confirmLabel: 'Disable package',
      description: expect.stringContaining('Balancing will be disabled'),
    });
    expect(refloatControlConfirmation('flywheel', true)).toMatchObject({
      confirmLabel: 'Enable flywheel',
      description: expect.stringContaining('nose-up'),
    });
    expect(refloatControlConfirmation('package', true)).toBeNull();
    expect(refloatControlConfirmation('flywheel', false)).toBeNull();
    expect(refloatControlConfirmation('leds', false)).toBeNull();
  });

  it('gates shutdown from authoritative controller action state and warns about no-op controllers', () => {
    const ready = connection('ready');
    expect(controllerShutdownDisabled(ready)).toBe(true);

    ready.controllerActions = { shutdownAvailable: true, pendingAction: null };
    expect(controllerShutdownDisabled(ready)).toBe(false);

    ready.controllerActions = { shutdownAvailable: false, pendingAction: 'shutdown' };
    expect(controllerShutdownDisabled(ready)).toBe(true);
    expect(controllerShutdownConfirmation).toEqual({
      title: 'Shut down controller?',
      description: expect.stringContaining('Not all controllers support software shutdown'),
      confirmLabel: 'Shut down',
    });
  });
});

it('requires confirmed inactive beta timeout for configuration and package actions', () => {
  const ready = connection('ready');
  ready.refloatControls = { ...refloatControls, imuTimeoutAvailable: true };
  ready.firmware = {
    vescVersion: '6.6',
    packageName: 'refloat',
    packageVersion: '1.3.1-beta2',
    accessMode: 'readWrite',
    supported: true,
  };
  const summary = {
    availability: 'ready',
    writable: true,
    tuneApplySupported: true,
    packageVersion: '1.3.1-beta2',
    pendingOperation: null,
  } as NonNullable<ActiveConnection['refloatConfiguration']>;
  for (const active of [null, true, false]) {
    ready.latestSample = {
      rideState: 'idle',
      packageState: 'ready',
      packageMode: 'normal',
      imuTimeoutActive: active,
    } as ActiveConnection['latestSample'];
    expect(refloatConfigurationWriteUnavailableReason(ready, summary) === null).toBe(active === false);
    const actions = refloatMenuActions(ready);
    expect(actions.find((action) => action.control === 'package')?.disabled).toBe(active !== false);
  }
  ready.latestSample = { ...ready.latestSample!, imuTimeoutActive: false };
  ready.refloatConfiguration = { ...summary, writeBlockReason: 'imuTimeoutUnconfirmed' };
  expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration)).toContain('confirm');
  expect(refloatMenuActions(ready).find((action) => action.control === 'package')?.disabled).toBe(true);
  ready.latestSample = { ...ready.latestSample!, rideState: 'riding' };
  expect(refloatConfigurationWriteUnavailableReason(ready, ready.refloatConfiguration, 'applyTune')).toContain(
    'confirm'
  );
});
