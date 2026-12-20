import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BmsConfigurationModel, bmsConfigurationFixtures, ennoidSettings } from '../fixture/bms-configuration.ts';
import { ennoidNode } from './support/ennoid.ts';
import { encodeBmsFirmwarePayload } from '../fixture/bms.ts';
import { FrameAssembler } from '../fixture/frame.ts';
import { canonicalCanBms, canonicalDirectBms, softwareBmsScenarios } from '../fixture/scenarios.ts';
import { ConformanceClient, ConformanceError } from '../src/client.ts';
import { assertMethodCoverage } from '../src/method-coverage.ts';
import { makeDirectTarget } from '../targets/direct.ts';
import type { BackendResult } from '../../frontend/src/lib/backend/contract.ts';

const hasError = (code: string) => (error: unknown) => error instanceof ConformanceError && error.error.code === code;

for (const version of ['6.00', '6.06'] as const) {
  test(`direct BMS ${version} settings match the pinned firmware`, { timeout: 60_000 }, async () => {
    const model = new BmsConfigurationModel(version);
    const localBms = {
      ...(version === '6.00' ? canonicalDirectBms : canonicalCanBms),
      canId: undefined,
      settings: model,
    };
    const board = { ...softwareBmsScenarios['standalone-direct-vbms'].board, transport: localBms.firmware, localBms };
    const fixture = bmsConfigurationFixtures[version];
    const assembler = new FrameAssembler();
    const requests: Uint8Array[] = [];
    const target = makeDirectTarget({
      board,
      onWrite: (bytes) => requests.push(...assembler.append(bytes)),
      onSpeech: () => assert.fail('Unexpected speech'),
    });
    const endpoint = await target.start();
    const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
    try {
      await assert.rejects(client.request('bms.configuration.open', {}), hasError('invalid_state'));
      const connect = async () => {
        await client.request('bluetooth.scan', { timeoutMs: 5000 });
        const discovery = await client.waitForState((state) => state.discoveredDevices.length > 0);
        await client.request('device.connect', {
          deviceId: discovery.discoveredDevices[0]!.deviceId,
          trackingMode: 'guest',
        });
        return client.waitForState((state) => state.activeConnection?.bms.status === 'attached');
      };
      const connected = await connect();
      assert.ok(connected.activeConnection?.bmsConfiguration);
      assert.ok(requests.every((packet) => [0, 96].includes(packet[0]!)));
      const summary = await client.request('bms.configuration.open', {});
      assert.equal(summary.schemaFingerprint, fixture.fingerprint);
      const connectionGeneration = summary.connectionGeneration;
      const fieldNames = new Set<string>();
      let cursor: string | null = null;
      do {
        const page: BackendResult<'bms.configuration.schema'> = await client.request('bms.configuration.schema', {
          connectionGeneration,
          cursor,
        });
        for (const field of page.fields) fieldNames.add(field.name);
        cursor = page.nextCursor;
      } while (cursor);
      assert.deepEqual([...fieldNames].sort(), [...fixture.fieldOrder].sort());
      const current = await client.request('bms.configuration.read', {
        connectionGeneration,
        source: 'current',
        refresh: false,
      });
      assert.deepEqual(current.values, fixture.currentValues);
      const defaults = await client.request('bms.configuration.read', { connectionGeneration, source: 'default' });
      assert.deepEqual(defaults.values, fixture.defaultValues);
      assert.equal(model.writes, 0);
      const request = {
        connectionGeneration,
        packageVersion: version,
        schemaFingerprint: fixture.fingerprint,
        wireSignature: fixture.signature,
        baseRevision: current.revision,
        values:
          version === '6.00'
            ? { ...current.values, send_can_status_rate_hz: { type: 'integer' as const, value: 25 } }
            : { ...current.values, ble_name: { type: 'string' as const, value: 'BenchBMS' } },
      };
      await assert.rejects(client.request('bms.configuration.write', { ...request, values: {} }));
      if (version === '6.06') {
        await assert.rejects(
          client.request('bms.configuration.write', {
            ...request,
            values: { ...request.values, ble_name: { type: 'string', value: 'ééééé' } },
          })
        );
      }
      assert.equal(model.writes, 0);
      const written = await client.request('bms.configuration.write', request);
      assertMethodCoverage('bmsConfiguration', client);
      assert.equal(written.matches, true);
      assert.deepEqual(written.values, request.values);
      assert.equal(
        Buffer.from(requests.find((packet) => packet[0] === 95)!.subarray(2)).toString('hex'),
        fixture.write
      );
      assert.ok(requests.every((packet) => [0, 92, 93, 94, 95, 96].includes(packet[0]!)));

      if (version === '6.06') {
        model.writeMode = 'dropAck';
        await assert.rejects(
          client.request(
            'bms.configuration.write',
            {
              ...request,
              baseRevision: written.revision,
              values: current.values,
            },
            8000
          ),
          hasError('unavailable')
        );
        assert.equal(model.writes, 2);
        const reread = await client.request('bms.configuration.read', { connectionGeneration, source: 'current' });
        assert.deepEqual(reread.values, current.values);
        await client.request('device.disconnect', {});
        await client.waitForState((state) => state.activeConnection === null);
        await connect();
        await client.request('bms.configuration.open', {});
        await assert.rejects(client.request('bms.configuration.write', request), hasError('invalid_state'));
        assert.equal(model.writes, 2);
        await client.request('device.disconnect', {});
        await client.waitForState((state) => state.activeConnection === null);
        localBms.settings = new BmsConfigurationModel('6.00');
        await connect();
        const start = requests.length;
        await assert.rejects(client.request('bms.configuration.open', {}), hasError('unavailable'));
        assert.ok(requests.slice(start).every((packet) => packet[0] === 92 || packet[0] === 96));
      }
    } finally {
      client.close();
      await target.stop();
    }
  });
}

test('board-attached BMS configuration stays unavailable', { timeout: 45_000 }, async () => {
  const board = softwareBmsScenarios['direct-controller-plus-can-vbms'].board;
  const assembler = new FrameAssembler();
  const requests: number[][] = [];
  const target = makeDirectTarget({
    board,
    onWrite: (bytes) => requests.push(...assembler.append(bytes).map((packet) => [...packet])),
    onSpeech: () => {},
  });
  const endpoint = await target.start();
  const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
  try {
    await client.request('bluetooth.scan', { timeoutMs: 5000 });
    const discovery = await client.waitForState((state) => state.discoveredDevices.length > 0);
    await client.request('device.connect', {
      deviceId: discovery.discoveredDevices[0]!.deviceId,
      trackingMode: 'guest',
    });
    const ready = await client.waitForState((state) => state.activeConnection?.bms.status === 'attached');
    assert.equal(ready.activeConnection?.deviceKind, 'board');
    assert.equal(ready.activeConnection?.bmsConfiguration, null);
    await assert.rejects(client.request('bms.configuration.open', {}), hasError('invalid_state'));
    assert.ok(requests.some(([command, , inner]) => command === 34 && inner === 96));
    assert.ok(
      requests.every(([command, , inner]) => command !== 34 || inner === undefined || inner < 92 || inner > 95)
    );
  } finally {
    client.close();
    await target.stop();
  }
});

for (const scenario of ['direct-controller-plus-can-vbms', 'express-plus-controller-and-vbms'] as const) {
  test(
    `${scenario} reports unsupported BMS firmware without reading or configuring it`,
    { timeout: 60_000 },
    async () => {
      const payload = encodeBmsFirmwarePayload('Test BMS', new Uint8Array(12).fill(0x22));
      payload[2] = 5;
      const bms = {
        ...canonicalCanBms,
        firmware: { ...canonicalDirectBms.firmware, hardwareName: 'Test BMS', minor: 5, payload },
      };
      const assembler = new FrameAssembler();
      const requests: number[][] = [];
      const target = makeDirectTarget({
        board: { ...softwareBmsScenarios[scenario].board, bmsNodes: [bms] },
        onWrite: (bytes) => requests.push(...assembler.append(bytes).map((packet) => [...packet])),
        onSpeech: () => {},
      });
      const endpoint = await target.start();
      const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
      try {
        await client.request('bluetooth.scan', { timeoutMs: 5000 });
        const discovery = await client.waitForState((state) => state.discoveredDevices.length > 0);
        await client.request('device.connect', {
          deviceId: discovery.discoveredDevices[0]!.deviceId,
          trackingMode: 'guest',
        });
        const ready = await client.waitForState((state) => state.activeConnection?.bms.status === 'unsupported');
        assert.equal(ready.activeConnection?.state, 'ready');
        assert.deepEqual(ready.activeConnection?.bms, {
          status: 'unsupported',
          connection: null,
          latestSnapshot: null,
          candidates: [{ connection: { kind: 'can', canId: 42 }, hardwareName: 'Test BMS', vescVersion: '6.05' }],
        });
        await assert.rejects(client.request('bms.configuration.open', {}), hasError('invalid_state'));
        assert.deepEqual(
          requests.filter(([command, id]) => command === 34 && id === 42),
          [[34, 42, 0]]
        );
      } finally {
        client.close();
        await target.stop();
      }
    }
  );
}

for (const [scenario, hardwareName, minor] of [
  ['direct-controller-plus-can-vbms', 'ENNOID-XLITE-24-V4', 5],
  ['express-plus-controller-and-vbms', 'ENNOID-MASTER-XLITE', 2],
  ['standalone-direct-vbms', 'ENNOID-XLITE-12-V4', 6],
  ['standalone-direct-vbms', 'ENNOID-XLITE-24-V4', 5],
  ['standalone-direct-vbms', 'ENNOID-MASTER-XLITE', 2],
  ['standalone-direct-vbms', 'ENNOID-XLITE-12-V2', 0],
] as const) {
  test(`${scenario} ${hardwareName} 6.0${minor} telemetry and settings`, { timeout: 60_000 }, async () => {
    const direct = scenario === 'standalone-direct-vbms';
    const version = '6.0' + minor;
    const settings = ennoidSettings[version]!;
    const model = new BmsConfigurationModel(settings);
    const node = ennoidNode(hardwareName, minor, direct, model);
    const firmware = node.firmware;
    const assembler = new FrameAssembler();
    const requests: number[][] = [];
    const target = makeDirectTarget({
      board: {
        ...softwareBmsScenarios[scenario].board,
        ...(direct ? { transport: firmware, localBms: node } : { bmsNodes: [node] }),
      },
      onWrite: (bytes) => requests.push(...assembler.append(bytes).map((packet) => [...packet])),
      onSpeech: () => {},
    });
    const endpoint = await target.start();
    const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
    try {
      await client.request('bluetooth.scan', { timeoutMs: 5000 });
      const discovery = await client.waitForState((state) => state.discoveredDevices.length > 0);
      await client.request('device.connect', {
        deviceId: discovery.discoveredDevices[0]!.deviceId,
        trackingMode: 'guest',
      });
      const state = await client.waitForState((state) => state.activeConnection?.bms.status === 'attached');
      const active = state.activeConnection!;
      assert.equal(active.deviceKind, direct ? 'bms' : 'board');
      assert.equal(active.state, 'ready');
      assert.equal(active.bms.ennoid, true);
      assert.deepEqual(active.bms.connection, direct ? { kind: 'direct' } : { kind: 'can', canId: 42 });
      if (direct) assert.ok(active.bmsConfiguration);
      else {
        assert.equal(active.bmsConfiguration, null);
        await assert.rejects(client.request('bms.configuration.open', {}), hasError('invalid_state'));
      }
      const reading = active.bms.latestSnapshot!;
      assert.equal(reading.icTemperatureC, minor === 0 ? 28 : null);
      assert.equal(reading.stateOfHealth, minor === 0 ? null : 0.95);
      assert.equal(reading.pressurePa, null);
      assert.equal(reading.highestCircuitryTemperatureC, minor === 0 ? 28 : 25);
      assert.equal(reading.highestCellTemperatureC, 27);
      assert.equal(reading.status, minor === 6 ? 'CHARGING' : null);
      assert.equal(reading.dataVersion, minor === 6 ? 0 : null);
      assert.equal(reading.balancing[1], true);
      assert.deepEqual(reading.cellVoltagesV, Array(hardwareName.includes('-12-') ? 12 : 24).fill(4));
      const traffic = direct
        ? requests
        : requests.filter(([cmd, id]) => cmd === 34 && id === 42).map((p) => p.slice(2));
      assert.deepEqual(traffic[0], [0]);
      assert.ok(traffic.length > 1);
      for (const request of traffic.slice(1)) assert.deepEqual(request, [96]);
      if (!direct) return;

      const summary = await client.request('bms.configuration.open', {});
      assert.equal(summary.schemaFingerprint, settings.fingerprint);
      assert.equal(summary.wireSignature, settings.signature);
      assert.equal(summary.packageVersion, version);
      const { connectionGeneration } = summary;
      const names = new Set<string>();
      let cursor: string | null = null;
      do {
        const page: BackendResult<'bms.configuration.schema'> = await client.request('bms.configuration.schema', {
          connectionGeneration,
          cursor,
        });
        for (const field of page.fields) names.add(field.name);
        cursor = page.nextCursor;
      } while (cursor);
      assert.deepEqual(names, new Set(settings.fieldOrder));
      const current = await client.request('bms.configuration.read', { connectionGeneration, source: 'current' });
      const defaults = await client.request('bms.configuration.read', { connectionGeneration, source: 'default' });
      assert.deepEqual(current.values.controller_id, { type: 'integer', value: 42 });
      assert.deepEqual(defaults.values.controller_id, { type: 'integer', value: 10 });
      assert.equal(model.writes, 0);
      const request = {
        connectionGeneration,
        packageVersion: version,
        schemaFingerprint: settings.fingerprint,
        wireSignature: settings.signature,
        baseRevision: current.revision,
        values: { ...current.values, buzzer: { type: 'integer' as const, value: 1 } },
      };
      await assert.rejects(client.request('bms.configuration.write', { ...request, wireSignature: 0 }));
      assert.equal(model.writes, 0);
      const written = await client.request('bms.configuration.write', request);
      assert.equal(written.matches, true);
      assert.deepEqual(written.values, request.values);
      assert.deepEqual(
        requests.filter(([code]) => code === 95),
        [[95, 0, ...Buffer.from(settings.write, 'hex')]]
      );
      assert.equal(model.writes, 1);
      if (minor === 0) {
        // This 6.00 image reports two sensors after requesting one on a two-IC pack.
        model.readbackOverride = Buffer.from(settings.write, 'hex');
        model.readbackOverride[8] = 2;
        const adjusted = await client.request('bms.configuration.write', {
          ...request,
          baseRevision: written.revision,
          values: { ...written.values, temp_num: { type: 'integer', value: 1 } },
        });
        assert.equal(adjusted.matches, false);
        assert.deepEqual(adjusted.changedFields, ['temp_num']);
        assert.deepEqual(adjusted.values.temp_num, { type: 'integer', value: 2 });
      }
      if (minor === 2) {
        model.writeMode = 'refuse';
        const start = requests.length;
        await assert.rejects(
          client.request(
            'bms.configuration.write',
            {
              ...request,
              baseRevision: written.revision,
              values: current.values,
            },
            8000
          ),
          hasError('unavailable')
        );
        const reread = await client.request('bms.configuration.read', {
          connectionGeneration,
          source: 'current',
          refresh: true,
        });
        assert.deepEqual(reread.values, written.values);
        assert.deepEqual(
          requests
            .slice(start)
            .map(([cmd]) => cmd)
            .filter((cmd) => cmd !== 96),
          [95, 93]
        );
      }
      if (minor === 6 || minor === 5) {
        await client.request('device.disconnect', {});
        await client.waitForState((state) => state.activeConnection === null);
        node.settings = new BmsConfigurationModel(minor === 6 ? '6.06' : ennoidSettings['6.02']!);
        await client.request('bluetooth.scan', { timeoutMs: 5000 });
        const next = await client.waitForState((state) => state.discoveredDevices.length > 0);
        await client.request('device.connect', {
          deviceId: next.discoveredDevices[0]!.deviceId,
          trackingMode: 'guest',
        });
        await client.waitForState((state) => state.activeConnection?.bms.status === 'attached');
        const start = requests.length;
        await assert.rejects(client.request('bms.configuration.open', {}), hasError('unavailable'));
        assert.ok(requests.slice(start).every(([code]) => code === 92 || code === 96));
      }
    } finally {
      client.close();
      await target.stop();
    }
  });
}
