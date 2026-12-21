import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { ambiguousThor } from '../fixture/boards.ts';
import { FrameAssembler } from '../fixture/frame.ts';
import { softwareBmsScenarios } from '../fixture/scenarios.ts';
import { ConformanceClient } from '../src/client.ts';
import { exerciseAutoConnect } from '../src/suite.ts';
import { makeDirectTarget } from '../targets/direct.ts';

test(
  'manual and foreground auto-connect recover when only the BMS is initially online',
  { timeout: 60_000 },
  async () => {
    const board = { ...softwareBmsScenarios['express-plus-controller-and-vbms'].board };
    const frames = new FrameAssembler();
    const attempts: number[][][] = [];
    const scanTimes: number[][] = [];
    let scans = 0;
    const target = makeDirectTarget({
      board,
      onSpeech: () => {},
      onWrite(bytes) {
        for (const packet of frames.append(bytes)) {
          if (packet[0] === 0) {
            attempts.push([]);
            scanTimes.push([]);
            if (attempts.length === 1) continue; // Save the board while fully powered.
            scans = 0;
            board.silentCanIds = [1];
            board.canPingIds = [42];
          }
          if (packet[0] === 62) scanTimes.at(-1)!.push(performance.now());
          if (packet[0] === 62 && ++scans === 2) {
            board.silentCanIds = [];
            board.canPingIds = [1, 42];
          }
          if (packet[0] === 62 || (packet[0] === 34 && packet[2] === 0)) {
            attempts.at(-1)!.push([...packet]);
          }
        }
      },
    });

    const endpoint = await target.start();
    let client = await ConformanceClient.open(endpoint.url, endpoint.origin);
    try {
      const { settings } = await client.request('state.get', {});
      await client.request('settings.update', {
        expectedRevision: settings.revision,
        patch: { safetyDisclaimerAccepted: true },
      });
      // Establish the saved board, then repeat manual Connect during startup to learn the route.
      for (let i = 0; i < 2; i++) {
        await client.request('bluetooth.scan', { timeoutMs: 5000 });
        const state = await client.waitForState((s) => s.discoveredDevices.length > 0);
        await client.request('device.connect', {
          deviceId: state.discoveredDevices[0]!.deviceId,
          trackingMode: 'saved',
        });
        await client.waitForState((s) => s.activeConnection?.state === 'ready');
        await client.request('device.disconnect', {});
      }
      client = await exerciseAutoConnect(target, client);
    } finally {
      client.close();
      await target.stop();
    }

    const recovery = [[62], [34, 42, 0], [62], [34, 1, 0], [34, 42, 0]];
    assert.deepEqual(attempts, [[[62], [34, 1, 0], [34, 42, 0]], recovery, [[34, 1, 0], ...recovery]]);
    for (const times of scanTimes.slice(1)) {
      assert.ok(times[1]! - times[0]! >= 1800, 'fast scans must allow time for the motor to boot');
    }
  }
);

for (const scenario of ['silent inventory', 'late controller selection'] as const) {
  test(`startup: ${scenario} does not reconnect Bluetooth`, { timeout: 30_000 }, async () => {
    const silentCanIds = [1, 2, 3, 4, 5, 6];
    const board = { ...ambiguousThor, requestPolicy: 'interactive' as const, silentCanIds, canPingIds: silentCanIds };
    const frames = new FrameAssembler();
    let scans = 0;
    let connections = 0;
    const target = makeDirectTarget({
      board,
      onSpeech: () => {},
      onWrite(bytes) {
        for (const packet of frames.append(bytes)) {
          if (packet[0] === 0) connections++;
          if (packet[0] === 62 && ++scans === 2 && scenario === 'late controller selection') {
            board.canPingIds = [7, 42];
          }
        }
      },
    });
    let client: ConformanceClient | undefined;
    try {
      const endpoint = await target.start();
      client = await ConformanceClient.open(endpoint.url, endpoint.origin);
      await client.request('bluetooth.scan', { timeoutMs: 5000 });
      const state = await client.waitForState((s) => s.discoveredDevices.length > 0);
      const deviceId = state.discoveredDevices[0]!.deviceId;
      await client.request('device.connect', { deviceId, trackingMode: 'guest' });
      const result = await client.waitForState(
        (s) => ['failed', 'selecting_controller', 'reconnecting'].includes(s.activeConnection?.state ?? ''),
        { timeoutMs: 14_000 }
      );
      if (scenario === 'silent inventory') {
        assert.equal(result.activeConnection?.state, 'failed');
        assert.equal(result.activeConnection.connectionIssue?.code, 'identification_timeout');
        await sleep(1200);
        assert.equal((await client.request('state.get', {})).activeConnection?.state, 'failed');
      } else {
        assert.equal(result.activeConnection?.state, 'selecting_controller');
        await sleep(5000); // Cross the original ten-second deadline.
        assert.equal((await client.request('state.get', {})).activeConnection?.state, 'selecting_controller');
        await client.request('device.selectController', { deviceId, canId: 42 });
        await client.waitForState((s) => s.activeConnection?.state === 'ready');
      }
      assert.equal(connections, 1);
      assert.equal(scans, 2);
      await client.request('device.disconnect', {});
    } finally {
      client?.close();
      await target.stop();
    }
  });
}
