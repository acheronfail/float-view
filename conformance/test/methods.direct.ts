import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ambiguousThor, directThor } from '../fixture/boards.ts';
import { ControllerShutdownModel } from '../fixture/controller-shutdown.ts';
import { refloatCodecs } from '../fixture/refloat.ts';
import { RefloatControlModel } from '../fixture/refloat-controls.ts';
import { InteractiveTelemetrySource } from '../fixture/telemetry.ts';
import { ConformanceClient, ConformanceError } from '../src/client.ts';
import { assertMethodCoverage } from '../src/method-coverage.ts';
import { exerciseRefloatConfiguration, runBoardExportConformance, type Target } from '../src/suite.ts';
import { makeDirectTarget } from '../targets/direct.ts';

async function withClient(target: Target, check: (client: ConformanceClient) => Promise<void>) {
  let client: ConformanceClient | undefined;
  try {
    const endpoint = await target.start();
    client = await ConformanceClient.open(endpoint.url, endpoint.origin);
    const state = await client.request('state.get', {});
    await client.request('settings.update', {
      expectedRevision: state.settings.revision,
      patch: { safetyDisclaimerAccepted: true, minimumSessionDistance: 0 },
    });
    await check(client);
  } finally {
    client?.close();
    await target.stop();
  }
}

async function connect(client: ConformanceClient) {
  await client.request('bluetooth.scan', { timeoutMs: 5000 });
  const scanned = await client.waitForState((s) => s.discoveredDevices.length > 0);
  const deviceId = scanned.discoveredDevices[0]!.deviceId;
  await client.request('device.connect', { deviceId, trackingMode: 'saved' });
  return deviceId;
}

const noSpeech = () => assert.fail('Unexpected speech');
const invalidState = (error: unknown) => error instanceof ConformanceError && error.error.code === 'invalid_state';

test('direct: settings presentation does not invent a permission grant', async () => {
  await withClient(makeDirectTarget({ settingsPresentation: true, onSpeech: noSpeech }), async (client) => {
    const state = await client.request('state.get', {});
    assert.equal(state.location.permissionAction, 'openSettings');
    const rows = await client.request('permissions.recover', { permission: 'location', action: 'openSettings' });
    assert.equal(rows.find((row) => row.permission === 'location')?.action, 'openSettings');
    const location = await client.request('location.openSettings', {});
    assert.deepEqual(location, state.location);
    assert.deepEqual(await client.request('announcements.openVoiceSettings', {}), { accepted: true });
    assertMethodCoverage('settingsPresentation', client);
  });
});

test('direct: select the supported controller and forget the disconnected board', async () => {
  await withClient(makeDirectTarget({ board: ambiguousThor, onSpeech: noSpeech }), async (client) => {
    const deviceId = await connect(client);
    const selecting = await client.waitForState((s) => s.activeConnection?.state === 'selecting_controller');
    assert.deepEqual(
      selecting.activeConnection!.controllerCandidates.map((c) => c.canId),
      [7, 42]
    );
    await assert.rejects(client.request('device.selectController', { deviceId, canId: 7 }), invalidState);
    assert.deepEqual(await client.request('device.selectController', { deviceId, canId: 42 }), { accepted: true });
    const ready = await client.waitForState((s) => s.activeConnection?.state === 'ready');
    const savedDeviceId = ready.activeConnection!.savedDeviceId!;
    const profile = await client.request('boardProfile.get', { savedDeviceId });
    assert.equal(profile.values.preferredCanId, 42);
    await assert.rejects(client.request('savedDevice.delete', { savedDeviceId }), invalidState);
    await client.request('session.end', { sessionId: ready.activeConnection!.activeSession!.sessionId });
    await client.waitForState((s) => s.activeConnection === null && s.pausedRide === null);
    assert.deepEqual(await client.request('savedDevice.delete', { savedDeviceId }), { accepted: true });
    const after = await client.request('state.get', {});
    assert.ok(!after.savedDevices.some((d) => d.savedDeviceId === savedDeviceId));
    assertMethodCoverage('controllerSelection', client);
  });
});

test('direct: idle board accepts Refloat controls and shutdown', async () => {
  const controller = directThor.controllers[0]!;
  const board = {
    ...directThor,
    controllers: [
      {
        ...controller,
        refloatControls: new RefloatControlModel('1.2.3'),
        shutdown: new ControllerShutdownModel('no-op'),
        refloat: refloatCodecs['1.2.3'],
        telemetry: new InteractiveTelemetrySource(),
      },
    ],
  };
  await withClient(makeDirectTarget({ board, onSpeech: noSpeech }), async (client) => {
    await connect(client);
    const idle = await client.waitForState((s) => s.activeConnection?.refloatControls?.fatalErrorClearable === true);
    const cleared = await client.request('refloat.fatalError.clear', {});
    assert.equal(cleared.fatalErrorLatched, false);
    const enabled = idle.activeConnection!.refloatControls!.packageEnabled!;
    const controls = await client.request('refloat.control.set', { control: 'package', enabled });
    assert.equal(controls.packageEnabled, enabled);
    await client.waitForState((s) => s.activeConnection?.controllerActions.shutdownAvailable === true);
    assert.deepEqual(await client.request('controller.shutdown', {}), { accepted: true });
    assertMethodCoverage('idleControls', client);
  });
});

test('direct: writable Refloat settings and tune readback', { timeout: 150_000 }, async () => {
  const target = makeDirectTarget({
    telemetry: new InteractiveTelemetrySource(),
    refloatVersion: '1.3.1',
    onSpeech: noSpeech,
  });
  await withClient(target, async (client) => {
    await connect(client);
    const ready = await client.waitForState(
      (s) =>
        s.activeConnection?.latestSample?.rideState === 'idle' &&
        s.activeConnection.refloatConfiguration?.availability === 'ready',
      { timeoutMs: 20000 }
    );
    await exerciseRefloatConfiguration(client, ready, true);
    assertMethodCoverage('refloatSettings', client);
  });
});

test('direct: board export', async () => {
  await runBoardExportConformance(makeDirectTarget(), 'boardExport');
});

test('direct: app transfer on a disposable store', async () => {
  await runBoardExportConformance(makeDirectTarget(), 'appTransfer');
});
