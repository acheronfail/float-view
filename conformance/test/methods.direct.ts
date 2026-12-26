import type { RefloatConfigurationSchemaPage } from '../../frontend/src/lib/backend/contract.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ambiguousThor, composeBoard, composeInteractiveBoard, directThor } from '../fixture/boards.ts';
import { ControllerShutdownModel } from '../fixture/controller-shutdown.ts';
import { encodeFirmwarePayload, thor300 } from '../fixture/firmware.ts';
import { FrameAssembler } from '../fixture/frame.ts';
import { RefloatConfigurationModel } from '../fixture/refloat-configuration.ts';
import { refloatCodecs } from '../fixture/refloat.ts';
import { RefloatControlModel } from '../fixture/refloat-controls.ts';
import { canonicalCanBms } from '../fixture/scenarios.ts';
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

for (const [reason, identity] of [
  ['7.01 test build', () => encodeFirmwarePayload(thor300, 7, 1, new Uint8Array(4), 1)],
  ['unknown release', () => encodeFirmwarePayload(thor300, 8, 0)],
  ['truncated baseline', (payload: Uint8Array) => payload.slice(0, payload.indexOf(0, 3) + 1)],
  ['unterminated hardware name', (payload: Uint8Array) => payload.slice(0, payload.indexOf(0, 3))],
  ['unexpected remainder', (payload: Uint8Array) => Uint8Array.from([...payload, 1])],
] as const) {
  test(`direct: reject ${reason} before Refloat negotiation or recording`, async () => {
    const board = composeBoard({ firmware: '6.06', refloat: '1.2.3', topology: 'direct' });
    board.firmware.payload = identity(board.firmware.payload);
    const frames = new FrameAssembler();
    const commands: number[][] = [];
    const target = makeDirectTarget({
      board,
      onSpeech: noSpeech,
      onWrite(bytes) {
        for (const payload of frames.append(bytes)) commands.push([...payload]);
      },
    });
    await withClient(target, async (client) => {
      await connect(client);
      const failed = await client.waitForState((s) => s.activeConnection?.state === 'failed');
      assert.equal(failed.activeConnection!.connectionIssue?.code, 'unsupported_controller');
      assert.equal(failed.activeConnection!.activeSession, null);
      assert.ok(failed.savedDevices.every((device) => device.summary.sessionCount === 0));
      await assert.rejects(client.request('refloat.control.set', { control: 'package', enabled: true }), invalidState);
      assert.deepEqual(commands, [[0]], 'only the initial firmware read is allowed');
    });
  });
}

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
        s.activeConnection.refloatConfiguration?.availability === 'deferred',
      { timeoutMs: 20000 }
    );
    await exerciseRefloatConfiguration(client, ready, true);
    assertMethodCoverage('refloatSettings', client);
  });
});

test('direct: failed schema open retains Live values and can be retried', async () => {
  const board = composeBoard({ firmware: '6.05', refloat: '1.2.1', topology: 'direct' });
  const model = board.refloatConfiguration!;
  const respond = model.respond.bind(model);
  let fail = true;
  model.respond = (payload, mode) => {
    if (payload[0] === 92 && fail) {
      fail = false;
      return Uint8Array.of(92, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0);
    }
    return respond(payload, mode);
  };
  await withClient(makeDirectTarget({ board, onSpeech: noSpeech }), async (client) => {
    await connect(client);
    await client.waitForState((s) => s.activeConnection?.refloatConfiguration?.availability === 'deferred');
    await assert.rejects(client.request('refloat.configuration.open', {}), ConformanceError);
    const live = await client.waitForState(
      (s) => s.activeConnection?.refloatConfiguration?.availability === 'deferred'
    );
    assert.equal(live.activeConnection!.refloatConfiguration!.currentLoaded, true);
    assert.equal((await client.request('refloat.configuration.open', {})).availability, 'ready');
  });
});

test('direct: disconnect cancels a deferred open before the next generation', async () => {
  const board = slowScanBoard();
  await withClient(
    makeDirectTarget({
      board,
      onSpeech: noSpeech,
      responseDelayMs: (kind) => (kind === 'refloat-configuration-schema' ? 500 : 0),
    }),
    async (client) => {
      const deviceId = await connect(client);
      await client.waitForState((s) => s.activeConnection?.refloatConfiguration?.availability === 'deferred');
      const cancelled = assert.rejects(client.request('refloat.configuration.open', {}), ConformanceError);
      await client.waitForState((s) => s.activeConnection?.refloatConfiguration?.pendingOperation === 'schema');
      await client.request('device.disconnect', {});
      await cancelled;
      await client.waitForState((s) => !s.activeConnection);
      await client.request('device.connect', { deviceId, trackingMode: 'saved' });
      const next = await client.waitForState(
        (s) => s.activeConnection?.refloatConfiguration?.availability === 'deferred'
      );
      assert.equal(next.activeConnection!.refloatConfiguration!.schemaFingerprint, null);
    }
  );
});

function slowScanBoard() {
  return composeInteractiveBoard({
    advertisedName: 'Slow scan',
    topology: 'direct',
    controllers: [{ alias: 'Motor', firmware: '6.05', refloat: '1.2.1', uuid: thor300.uuid, canId: 1 }],
    telemetry: new InteractiveTelemetrySource(),
    canPingIds: [canonicalCanBms.canId!],
    bmsNodes: [canonicalCanBms],
  });
}

test('direct: live samples continue during slow auxiliary CAN discovery', async () => {
  const board = slowScanBoard();
  const delay = 2600;
  let scanStarted = 0;
  let duringScan = 0;
  let pages = 0;
  let configurationRequests = 0;
  const target = makeDirectTarget({
    board,
    onSpeech: noSpeech,
    responseDelayMs(kind) {
      if (kind === 'can-ping') {
        scanStarted = performance.now();
        return delay;
      }
      if (kind.startsWith('refloat-configuration-')) configurationRequests++;
      if (kind === 'refloat-configuration-schema') pages++;
      if (scanStarted && performance.now() - scanStarted < delay) {
        assert.ok(kind === 'telemetry' || kind === 'refloat-control', kind);
        if (kind === 'telemetry') duringScan++;
      }
      return 0;
    },
  });
  await withClient(target, async (client) => {
    await connect(client);
    const first = await client.waitForState(() => scanStarted > 0);
    const sequence = first.activeConnection!.latestSample?.sequence ?? 0;
    await client.waitForState((s) => (s.activeConnection?.latestSample?.sequence ?? 0) >= sequence + 2);
    assert.ok(performance.now() - scanStarted < delay, 'samples stalled until the CAN reply');
    assert.ok(duringScan >= 2);
    const live = await client.waitForState((s) => s.activeConnection?.bms.status === 'attached');
    const summary = live.activeConnection!.refloatConfiguration!;
    assert.equal(summary.availability, 'deferred');
    assert.equal(summary.currentLoaded, true);
    assert.equal(summary.writable, false);
    assert.equal(summary.tuneApplySupported, false);
    assert.equal(summary.schemaFingerprint, null);
    const sessionId = live.activeConnection!.activeSession!.sessionId;
    assert.equal((await client.request('session.get', { sessionId })).tuneCount, 1);
    assert.equal(live.activeConnection!.refloatControls?.remoteTilt, 'configurationRequired');
    await assert.rejects(
      client.request('refloat.configuration.read', { source: 'current', refresh: false }),
      invalidState
    );
    const before = configurationRequests;
    const observed = await client.request('refloat.tune.list', { identity: 'current', limit: 50 });
    assert.deepEqual(observed.observation?.matchingIds, []);
    assert.ok(observed.observation?.id);
    assert.equal(configurationRequests, before);
    assert.deepEqual((await client.request('state.get', {})).activeConnection!.refloatConfiguration, summary);
    assert.equal(pages, 0);
    const opened = await client.request('refloat.configuration.open', {});
    assert.equal(opened.availability, 'ready');
    assert.equal(pages, 2);
    assert.equal(opened.schemaDownload, undefined);
    const current = await client.request('refloat.configuration.read', { source: 'current', refresh: true });
    assert.equal(current.identity.packageVersion, '1.2.1');
  });
});

test('direct: a Tune that times out behind a CAN scan never reaches the board', async () => {
  const board = slowScanBoard();
  board.controllers[0]!.firmware.payload = encodeFirmwarePayload(thor300, 6, 5, Uint8Array.of(1, 2, 3, 4), 0, 1);
  // A board download populates the cache. Inferred bundles never do.
  board.controllers[0]!.refloatConfiguration = new RefloatConfigurationModel('1.2.1', false, 'repacked');
  let warm = false;
  let scanning = false;
  let writes = 0;
  const target = makeDirectTarget({
    board,
    onSpeech: noSpeech,
    responseDelayMs(kind) {
      if (warm && kind === 'can-ping') {
        scanning = true;
        return 8500;
      }
      if (kind === 'refloat-configuration-write') writes++;
      return 0;
    },
  });
  await withClient(target, async (client) => {
    // Admit and cache the schema before racing a Tune against the next scan.
    await client.request('bluetooth.scan', { timeoutMs: 5000 });
    const scan = await client.waitForState((s) => s.discoveredDevices.length > 0);
    const deviceId = scan.discoveredDevices[0]!.deviceId;
    await client.request('device.connect', { deviceId, trackingMode: 'guest' });
    await client.waitForState((s) => s.activeConnection?.refloatConfiguration?.availability === 'deferred');
    const opening = client.request('refloat.configuration.open', {});
    const downloading = await client.waitForState((s) => !!s.activeConnection?.refloatConfiguration?.schemaDownload);
    const summary = downloading.activeConnection!.refloatConfiguration!;
    assert.equal(summary.writable, false);
    assert.equal(summary.pendingOperation, 'schema');
    assert.ok(summary.schemaDownload!.received > 0 && summary.schemaDownload!.received < summary.schemaDownload!.total);
    assert.equal((await opening).schemaDownload, undefined);
    await client.request('device.disconnect', {});
    await client.waitForState((s) => !s.activeConnection);
    warm = true;
    await client.request('device.connect', { deviceId, trackingMode: 'saved' });
    await client.waitForState((s) => scanning && !!s.activeConnection?.refloatConfiguration?.currentLoaded);
    const current = await client.request('refloat.configuration.read', { source: 'current', refresh: false });
    const values: typeof current.values = {};
    let cursor: string | null = null;
    do {
      const page: RefloatConfigurationSchemaPage = await client.request('refloat.configuration.schema', { cursor });
      for (const field of page.fields) if (field.tunable) values[field.name] = current.values[field.name]!;
      cursor = page.nextCursor;
    } while (cursor);
    assert.ok(values.kp?.type === 'double');
    values.kp = { type: 'double', value: values.kp.value + 1 };
    const tune = await client.request('refloat.tune.create', {
      name: 'Expired Tune',
      description: null,
      identity: current.identity,
      sourceRevision: current.revision,
      values,
    });
    await assert.rejects(
      client.request('refloat.tune.apply', {
        tuneId: tune.tuneId,
        expectedRevision: tune.revision,
        baseRevision: current.revision,
      }),
      (error) => error instanceof ConformanceError && error.error.code === 'unavailable'
    );
    await client.waitForState((s) => s.activeConnection?.bms.status === 'attached');
    const after = await client.request('refloat.configuration.read', { source: 'current', refresh: true });
    assert.equal(writes, 0);
    assert.deepEqual(after.values, current.values);
  });
});

test('direct: slow Refloat writes and Tune applications wait for verified readback', async () => {
  const board = composeBoard({ firmware: '6.05', refloat: '1.2.1', topology: 'direct' });
  let writes = 0;
  let verified = 0;
  const target = makeDirectTarget({
    board,
    onSpeech: noSpeech,
    responseDelayMs(kind) {
      // Each leg fits three seconds. Together they exceed the old service and client deadlines.
      if (kind === 'refloat-configuration-write') return ++writes === 1 ? 1800 : 2550;
      if (kind === 'refloat-configuration-current' && verified < writes) return ++verified === 1 ? 1900 : 2550;
      return 0;
    },
  });
  await withClient(target, async (client) => {
    await connect(client);
    const ready = await client.waitForState(
      (s) =>
        s.activeConnection?.latestSample?.rideState === 'idle' &&
        !!s.activeConnection.refloatConfiguration?.currentLoaded
    );
    await exerciseRefloatConfiguration(client, ready);
    assert.equal(writes, 2);
    assert.equal(verified, 2);
  });
});

test('direct: board export', async () => {
  await runBoardExportConformance(makeDirectTarget(), 'boardExport');
});

test('direct: app transfer on a disposable store', async () => {
  await runBoardExportConformance(makeDirectTarget(), 'appTransfer');
});

test('direct: guest startup recognizes saved Tunes without additional configuration traffic', async () => {
  const commands: string[] = [];
  const board = composeBoard({ firmware: '6.05', refloat: '1.2.1', topology: 'direct' });
  const model = board.refloatConfiguration!;
  const respond = model.respond.bind(model);
  let change: 'street' | 'trail' | 'invalid' = 'street';
  model.respond = (payload, mode) => {
    const reply = respond(payload, mode);
    if (reply?.[0] === 93) {
      if (change === 'invalid') return reply.slice(0, 5);
      // The 1.2.1 fixture starts with a four-byte signature then kp in tenths.
      if (change === 'trail') reply[7] = reply[7]! + 10;
    }
    return reply;
  };
  const target = makeDirectTarget({
    board,
    onSpeech: noSpeech,
    responseDelayMs(kind) {
      if (kind.startsWith('refloat-configuration-')) commands.push(kind);
      return 0;
    },
  });
  await withClient(target, async (client) => {
    const deviceId = await connect(client);
    await client.waitForState((s) => s.activeConnection?.refloatConfiguration?.availability === 'deferred');
    await client.request('refloat.configuration.open', {});
    const current = await client.request('refloat.configuration.read', { source: 'current', refresh: false });
    const values: typeof current.values = {};
    let cursor: string | null = null;
    do {
      const page: RefloatConfigurationSchemaPage = await client.request('refloat.configuration.schema', { cursor });
      for (const field of page.fields) if (field.tunable) values[field.name] = current.values[field.name]!;
      cursor = page.nextCursor;
    } while (cursor);
    const save = (name: string) =>
      client.request('refloat.tune.create', {
        name,
        description: null,
        identity: current.identity,
        sourceRevision: current.revision,
        values,
      });
    const street = await save('Street');
    assert.ok(values.kp?.type === 'double');
    values.kp = { type: 'double', value: values.kp.value + 1 };
    const trail = await save('Trail');
    commands.length = 0;
    assert.deepEqual(await client.request('refloat.tune.refresh', {}), { accepted: true });
    assert.deepEqual(commands, ['refloat-configuration-current']);
    await client.request('device.disconnect', {});
    await client.waitForState((s) => !s.activeConnection);
    const list = (cursor: string | null) =>
      client.request('refloat.tune.list', { identity: 'current', limit: 1, cursor });
    await assert.rejects(list(null), invalidState);
    commands.length = 0;
    await client.request('device.connect', { deviceId, trackingMode: 'guest' });
    const startup = await client.waitForState(
      (s) =>
        s.activeConnection?.state === 'ready' &&
        s.activeConnection.refloatConfiguration?.availability === 'deferred' &&
        s.activeConnection.refloatConfiguration.currentLoaded
    );
    assert.equal(startup.activeConnection!.activeSession, null);
    const first = await list(null);
    assert.ok(first.nextCursor);
    const second = await list(first.nextCursor);
    assert.equal(first.observation?.id, second.observation?.id);
    assert.deepEqual([...first.observation!.matchingIds, ...second.observation!.matchingIds], [street.tuneId]);
    assert.deepEqual(commands, ['refloat-configuration-current']);
    assert.equal(
      (await client.request('state.get', {})).activeConnection?.refloatConfiguration?.schemaFingerprint,
      null
    );
    const observationId = first.observation!.id;
    const preview = await client.request('refloat.tune.preview', { observationId, page: 0 });
    assert.ok(preview.more);
    for (const [key, value] of Object.entries(preview.values)) assert.deepEqual(value, street.values[key]);
    const capture = { observationId, name: 'Local', description: 'Guest' };
    const local = await client.request('refloat.tune.capture', capture);
    assert.deepEqual(local.values, street.values);
    assert.deepEqual(commands, ['refloat-configuration-current']);
    change = 'trail';
    commands.length = 0;
    assert.deepEqual(await client.request('refloat.tune.refresh', {}), { accepted: true });
    const refreshed = await client.request('refloat.tune.list', { identity: 'current', limit: 50 });
    assert.notEqual(refreshed.observation?.id, first.observation?.id);
    assert.deepEqual(refreshed.observation?.matchingIds, [trail.tuneId]);
    assert.deepEqual(commands, ['refloat-configuration-current']);
    const overwrite = { observationId, tuneId: local.tuneId, expectedRevision: local.revision };
    await assert.rejects(client.request('refloat.tune.capture', overwrite), invalidState);
    await assert.rejects(client.request('refloat.tune.capture', capture), invalidState);
    const updated = await client.request('refloat.tune.capture', {
      ...overwrite,
      observationId: refreshed.observation!.id,
    });
    assert.deepEqual(updated.values, trail.values);
    assert.deepEqual(updated.identity, local.identity);
    assert.equal(updated.description, local.description);
    assert.equal(updated.name, local.name);
    assert.deepEqual(commands, ['refloat-configuration-current']);
    change = 'invalid';
    await assert.rejects(client.request('refloat.tune.refresh', {}), ConformanceError);
    await assert.rejects(list(null), invalidState);
    await assert.rejects(
      client.request('refloat.tune.capture', { ...capture, observationId: refreshed.observation!.id }),
      invalidState
    );
    assert.deepEqual(await client.request('refloat.tune.get', { tuneId: local.tuneId }), updated);
    change = 'street';
    await client.request('refloat.tune.refresh', {});
    assert.deepEqual(
      (await client.request('refloat.tune.list', { identity: 'current', limit: 50 })).observation?.matchingIds,
      [street.tuneId]
    );
    assert.deepEqual(commands, Array(3).fill('refloat-configuration-current'));
    const config = (await client.request('state.get', {})).activeConnection!.refloatConfiguration!;
    assert.equal(config.availability, 'deferred');
    assert.equal(config.schemaFingerprint, null);
    assert.equal(config.tuneApplySupported, false);
  });
});
