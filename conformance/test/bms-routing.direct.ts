import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { FrameAssembler } from '../fixture/frame.ts';
import { canonicalCanBms, softwareBmsScenarios } from '../fixture/scenarios.ts';
import { ConformanceClient } from '../src/client.ts';
import { makeDirectTarget } from '../targets/direct.ts';

test('saved BMS routes survive restart, ignore guests and recover from a moved node', { timeout: 60_000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'float-view-bms-routing-'));
  const moved = { ...canonicalCanBms, canId: 43, values: { ...canonicalCanBms.values, reportedCanId: 43 } };
  const board = { ...softwareBmsScenarios['direct-controller-plus-can-vbms'].board, bmsNodes: [canonicalCanBms] };
  async function connect(trackingMode: 'guest' | 'saved', setPreference = false) {
    const frames = new FrameAssembler();
    const requests: number[][] = [];
    const target = makeDirectTarget({
      board,
      storageRoot: join(root, 'Sessions'),
      onSpeech: () => {},
      onWrite(bytes) {
        for (const packet of frames.append(bytes)) {
          if (packet[0] === 62 || (packet[0] === 34 && packet[2] === 0)) requests.push([...packet]);
        }
      },
    });
    let client: ConformanceClient | undefined;
    try {
      const endpoint = await target.start();
      client = await ConformanceClient.open(endpoint.url, endpoint.origin);
      const state = await client.request('state.get', {});
      if (!state.settings.safetyDisclaimerAccepted) {
        await client.request('settings.update', {
          expectedRevision: state.settings.revision,
          patch: { safetyDisclaimerAccepted: true },
        });
      }
      if (setPreference) {
        const savedDeviceId = state.savedDevices[0]!.savedDeviceId;
        const profile = await client.request('boardProfile.get', { savedDeviceId });
        assert.equal(profile.revision, 0);
        assert.equal(profile.values.preferredBmsCanId, null);
        await client.request('boardProfile.update', {
          savedDeviceId,
          expectedRevision: profile.revision,
          patch: { preferredBmsCanId: 42 },
        });
      }
      await client.request('bluetooth.scan', { timeoutMs: 5000 });
      const scan = await client.waitForState((s) => s.discoveredDevices.length > 0);
      await client.request('device.connect', { deviceId: scan.discoveredDevices[0]!.deviceId, trackingMode });
      const status = setPreference ? 'unavailable' : 'attached';
      const ready = await client.waitForState((s) => s.activeConnection?.bms.status === status);
      assert.equal(ready.activeConnection?.state, 'ready');
      if (!setPreference)
        assert.deepEqual(ready.activeConnection?.bms.connection, { kind: 'can', canId: board.bmsNodes[0]!.canId });
      await client.request('device.disconnect', {});
      return requests;
    } finally {
      client?.close();
      await target.stop();
    }
  }
  try {
    assert.deepEqual(await connect('saved'), [[62], [34, 42, 0]]);
    assert.deepEqual(await connect('saved'), [[34, 42, 0]]);
    board.bmsNodes = [moved];
    assert.deepEqual(await connect('guest'), [[62], [34, 43, 0]]);
    assert.deepEqual(await connect('saved'), [[34, 42, 0], [62], [34, 43, 0]]);
    assert.deepEqual(await connect('saved'), [[34, 43, 0]]);
    // The same controller behind Express needs one inventory, then both routes are known.
    board.transport = softwareBmsScenarios['express-plus-controller-and-vbms'].board.transport;
    assert.deepEqual(await connect('saved'), [[62], [34, 1, 0], [34, 43, 0]]);
    assert.deepEqual(await connect('saved'), [
      [34, 1, 0],
      [34, 43, 0],
    ]);
    assert.deepEqual(await connect('saved', true), [
      [34, 1, 0],
      [34, 42, 0],
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
