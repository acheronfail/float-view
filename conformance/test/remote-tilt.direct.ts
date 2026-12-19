import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { FrameAssembler } from '../fixture/frame.ts';
import { InteractiveTelemetrySource } from '../fixture/telemetry.ts';
import { ConformanceClient, ConformanceError } from '../src/client.ts';
import { assertMethodCoverage } from '../src/method-coverage.ts';
import { makeDirectTarget } from '../targets/direct.ts';

for (const [firmware, refloatVersion] of [
  ['6.02', '1.0.0'],
  ['6.05', '1.0.1'],
  ['6.06', '1.1.0'],
  ['7.00', '1.1.1'],
  ['6.02', '1.1.2'],
  ['6.05', '1.2.0'],
  ['6.06', '1.2.1'],
  ['7.00', '1.2.2'],
  ['6.05', '1.2.3'],
  ['6.06', '1.2.4'],
  ['6.06', '1.3.1-beta2'],
  ['7.00', '1.3.1-beta3'],
  ['7.00', '1.3.0'],
  ['6.06', '1.3.1'],
  ['7.00', '1.3.2'],
] as const) {
  test(`stock UART tilt on VESC ${firmware} with Refloat ${refloatVersion}`, async () => {
    const telemetry = new InteractiveTelemetrySource();
    const frames = new FrameAssembler();
    const joystick: Uint8Array[] = [];
    const target = makeDirectTarget({
      telemetry,
      refloatVersion,
      firmware,
      uartTilt: true,
      onSpeech: () => {},
      onWrite(bytes) {
        for (const payload of frames.append(bytes)) {
          if (payload[0] === 35) joystick.push(payload);
        }
      },
    });
    let owner: ConformanceClient | undefined;
    let observer: ConformanceClient | undefined;
    const gestureId = '00000000-0000-4000-8000-000000000001';
    const request = 'refloat.remoteTilt.input' as const;
    const invalidState = (error: unknown) => error instanceof ConformanceError && error.error.code === 'invalid_state';
    try {
      const endpoint = await target.start();
      const client = (owner = await ConformanceClient.open(endpoint.url, endpoint.origin));
      const other = (observer = await ConformanceClient.open(endpoint.url, endpoint.origin));
      const initial = await client.request('state.get', {});
      await client.request('settings.update', {
        expectedRevision: initial.settings.revision,
        patch: { safetyDisclaimerAccepted: true },
      });
      await client.request('bluetooth.requestPermission', {});
      await client.request('bluetooth.scan', { timeoutMs: 10000 });
      const scanned = await client.waitForState((state) => state.discoveredDevices.length > 0);
      await client.request('device.connect', {
        deviceId: scanned.discoveredDevices[0]!.deviceId,
        trackingMode: 'guest',
      });
      await client.waitForState((state) => state.activeConnection?.refloatControls?.remoteTilt === 'notBalancing');
      await assert.rejects(client.request(request, { gestureId, phase: 'begin', input: 50 }), invalidState);

      telemetry.setScene('cruise');
      await client.waitForState((state) => state.activeConnection?.refloatControls?.remoteTilt === 'ready');
      await client.request(request, { gestureId, phase: 'begin', input: 0 });
      await assert.rejects(other.request(request, { gestureId, phase: 'update', input: 50 }), invalidState);
      const held = client.waitForState((state) => (state.activeConnection?.latestSample?.remoteSetpointDeg ?? 0) > 2);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await client.request(request, { gestureId, phase: 'update', input: 50 });
        await delay(50);
      }
      const active = await held;
      assert.deepEqual([...joystick.at(-1)!], [35, 128, 192, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]);
      const beforeRelease = joystick.length;
      await other.request(request, { gestureId, phase: 'end' });
      assert.equal(joystick.length, beforeRelease, 'another client cannot center the owner’s gesture');
      await client.request(request, { gestureId, phase: 'end' });
      await client.waitForState((state) => state.activeConnection?.latestSample?.remoteSetpointDeg === 0, {
        afterRevision: active.revision,
        timeoutMs: 400,
      });
      assert.deepEqual(
        joystick.slice(beforeRelease).map((payload) => payload[2]),
        [128]
      );
      await assert.rejects(client.request(request, { gestureId, phase: 'update', input: 50 }), invalidState);

      const nextGestureId = '00000000-0000-4000-8000-000000000002';
      await client.request(request, { gestureId: nextGestureId, phase: 'begin', input: 0 });
      const heldAgain = other.waitForState(
        (state) => (state.activeConnection?.latestSample?.remoteSetpointDeg ?? 0) < -2
      );
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await client.request(request, { gestureId: nextGestureId, phase: 'update', input: -50 });
        await delay(50);
      }
      const beforeClose = joystick.length;
      const lastActive = await heldAgain;
      assertMethodCoverage('remoteTilt', client);
      client.close();
      await other.waitForState((state) => state.activeConnection?.latestSample?.remoteSetpointDeg === 0, {
        afterRevision: lastActive.revision,
        timeoutMs: 400,
      });
      assert.deepEqual(
        joystick.slice(beforeClose).map((payload) => payload[2]),
        [128]
      );
    } finally {
      observer?.close();
      owner?.close();
      await target.stop();
    }
  });
}
