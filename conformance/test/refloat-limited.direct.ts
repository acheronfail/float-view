import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { RefloatConfigurationSchemaPage } from '../../frontend/src/lib/backend/contract.ts';
import { composeBoard } from '../fixture/boards.ts';
import { RefloatConfigurationModel } from '../fixture/refloat-configuration.ts';
import { FrameAssembler } from '../fixture/frame.ts';
import { encodeFirmwarePayload } from '../fixture/firmware.ts';
import { idleTelemetry } from '../fixture/telemetry.ts';
import { ConformanceClient, ConformanceError } from '../src/client.ts';
import { makeDirectTarget } from '../targets/direct.ts';

const coreMask = 0x1042;
const numericMask = 0x7fffef80;
const slowMask = 0x1ff;
const denied = (error: unknown) => error instanceof ConformanceError && error.error.code === 'invalid_state';

for (const topology of ['direct', 'express'] as const) {
  for (const [release, numbers, suffix, scenario, halfSwitch = false] of [
    ['1.3.2', [1, 3, 2], '', 'verified', true],
    ['1.3.2', [1, 3, 2], '', 'invalid-current', true],
    ['1.4.0', [1, 4, 0], '', 'compatible', true],
    ['1.4.0', [1, 4, 0], '', 'riding', true],
    ['1.4.0', [1, 4, 0], '', 'imu-timeout-active', true],
    ['1.3.1-beta4', [1, 3, 1], 'beta4', 'verified'],
    ['1.3.2-beta1', [1, 3, 2], 'beta1', 'verified'],
    ['1.4.0-beta1', [1, 4, 0], 'beta1', 'compatible'],
    ['1.4.0-rc.1', [1, 4, 0], 'rc.1', 'compatible'],
    ['1.4.2', [1, 4, 2], '', 'optional-failure'],
    ['1.4.0', [1, 4, 0], '', 'unknown-state'],
    ['1.4.0', [1, 4, 0], '', 'imu-timeout-active'],
    ['1.4.0', [1, 4, 0], '', 'imu-timeout-unconfirmed'],
    ['1.4.0', [1, 4, 0], '', 'invalid-core'],
    ['1.4.0', [1, 4, 0], '', 'unavailable-schema'],
    ['1.4.0', [1, 4, 0], '', 'runtime-read-only'],
    ['2.0.0', [2, 0, 0], '', 'unverified-alert-protocol'],
    ['1.4.0', [1, 4, 0], '', 'bad-lighting'],
    ['1.4.0', [1, 4, 0], '', 'riding'],
  ] as const) {
    const label = halfSwitch ? `${scenario} with half switch` : scenario;
    test(`Refloat ${release} over ${topology}: ${label}`, { timeout: 30_000 }, async () => {
      const verified = scenario === 'verified' || scenario === 'invalid-current';
      const board = composeBoard({
        firmware: '6.06',
        firmwareTestVersion: 1,
        refloat: '1.3.1',
        topology,
        canId: 42,
        requestPolicy: 'interactive',
        telemetry: {
          phase: () => 'idle',
          next: () => ({ ...idleTelemetry, speedKph: 4, packageState: scenario === 'riding' ? 'running' : 'ready' }),
        },
      });
      assert.ok(board.refloatConfiguration);
      const crc = Uint8Array.of(0x12, 0x34, 0x56, 0x78);
      board.firmware.payload = encodeFirmwarePayload(board.controller, 6, 6, crc, 1, 1);
      if (scenario === 'unavailable-schema') {
        const respond = board.refloatConfiguration.respond.bind(board.refloatConfiguration);
        board.refloatConfiguration.respond = (payload, mode) =>
          payload[0] === 92 ? Uint8Array.of(92, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0) : respond(payload, mode);
      }
      const betaSchema = release === '1.3.2-beta1' || release === '1.4.0-beta1' || scenario === 'bad-lighting';
      if (betaSchema) {
        board.refloatConfiguration = new RefloatConfigurationModel('1.3.2-beta1');
      }
      if (halfSwitch) board.refloatConfiguration = new RefloatConfigurationModel('1.3.2-beta1', false, 'halfSwitch');
      if (scenario === 'invalid-current') {
        const respond = board.refloatConfiguration.respond.bind(board.refloatConfiguration);
        board.refloatConfiguration.respond = (payload, mode) => {
          const reply = respond(payload, mode);
          // A readable uint16 outside the editor range cannot pass strict re-encoding.
          if (reply?.[0] === 93) reply.set([0xff, 0xff], 284);
          return reply;
        };
      }
      if (scenario === 'runtime-read-only') {
        board.refloatConfiguration = new RefloatConfigurationModel('1.2.3');
      }
      if (scenario === 'bad-lighting') {
        const apply = board.refloatControls.apply.bind(board.refloatControls);
        board.refloatControls.apply = (payload, facts) =>
          payload[2] === 20 ? { accepted: true, response: Uint8Array.of(36, 101, 20, 0xff) } : apply(payload, facts);
      }
      if (verified) {
        board.refloatControls.recordImuTimeout(true);
        board.refloatControls.recordImuTimeout(false);
      }
      if (scenario === 'imu-timeout-active') board.refloatControls.recordImuTimeout(true);
      if (scenario === 'imu-timeout-unconfirmed') board.refloatControls.alertsResponse = () => undefined;
      const noSafetyProtocol = ['runtime-read-only', 'unverified-alert-protocol'].includes(scenario);
      const readOnly = noSafetyProtocol || scenario === 'invalid-current';
      const safetyBlock =
        scenario === 'imu-timeout-active'
          ? 'imuTimeoutActive'
          : scenario === 'imu-timeout-unconfirmed'
            ? 'imuTimeoutUnconfirmed'
            : readOnly
              ? 'unverifiedFirmware'
              : scenario === 'riding'
                ? 'riding'
                : null;
      board.limitedRefloat = !verified;
      const source = board.refloat;
      const info = source.infoPayload.slice();
      info.set(numbers, 25);
      info.fill(0, 28, 48);
      info.set(Buffer.from(suffix), 28);
      if (release === '1.3.2-beta1') info.set(Buffer.from('e96ddab4', 'hex'), 48);
      board.refloat = {
        ...source,
        version: release,
        infoPayload: info,
        respond(payload, sample) {
          if (payload[2] === 0) return { kind: 'info', payload: info };
          const reply = source.respond(payload, sample);
          if (reply?.kind !== 'telemetry' || reply.payload[2] !== 33) return reply;
          const value = reply.payload;
          const view = new DataView(value.buffer, value.byteOffset, value.byteLength);
          const mask = view.getUint32(4);
          if (mask === coreMask && scenario === 'invalid-core') view.setFloat32(20, Number.NaN);
          if (mask === numericMask && scenario === 'optional-failure') view.setFloat32(16, Number.NaN);
          if (mask & 2 && scenario === 'unknown-state') view.setUint32(16, 0x43000000);
          return reply;
        },
      };
      const frames = new FrameAssembler();
      const requests: number[][] = [];
      const diagnosticRoot = scenario === 'verified' ? mkdtempSync(join(tmpdir(), 'half-switch-')) : null;
      const target = makeDirectTarget({
        ...(diagnosticRoot ? { storageRoot: join(diagnosticRoot, 'Sessions') } : {}),
        board,
        telemetry: board.telemetry,
        onSpeech() {},
        onWrite(bytes) {
          for (const frame of frames.append(bytes)) requests.push([...frame]);
        },
      });
      let client: ConformanceClient | undefined;
      try {
        const endpoint = await target.start();
        const connected = (client = await ConformanceClient.open(endpoint.url, endpoint.origin));
        const initial = await connected.request('state.get', {});
        await connected.request('settings.update', {
          expectedRevision: initial.settings.revision,
          patch: { safetyDisclaimerAccepted: true },
        });
        await connected.request('bluetooth.requestPermission', {});
        await connected.request('bluetooth.scan', { timeoutMs: 5_000 });
        const scan = await connected.waitForState((state) => state.discoveredDevices.length > 0);
        await connected.request('device.connect', {
          deviceId: scan.discoveredDevices[0]!.deviceId,
          trackingMode: 'saved',
        });
        if (scenario !== 'invalid-core') {
          await connected.waitForState(
            (value) =>
              value.activeConnection?.state === 'ready' &&
              value.activeConnection.refloatConfiguration?.availability === 'deferred'
          );
          assert.ok(requests.every((frame) => (frame[0] === 34 ? frame[2] : frame[0]) !== 92));
          const opened = connected.request('refloat.configuration.open', {});
          if (scenario === 'unavailable-schema') await assert.rejects(opened, ConformanceError);
          else await opened;
        }
        const state = await connected.waitForState((value) => {
          const active = value.activeConnection;
          if (scenario === 'invalid-core') return active?.state === 'failed';
          if (scenario === 'unavailable-schema')
            return (
              active?.state === 'ready' &&
              active.latestSample !== null &&
              active.refloatConfiguration?.availability === 'deferred'
            );
          return (
            active?.state === 'ready' &&
            active.latestSample !== null &&
            active.refloatConfiguration?.availability === 'ready' &&
            (scenario === 'unknown-state' ||
              (active.refloatConfiguration.currentLoaded &&
                active.refloatConfiguration.writeBlockReason === safetyBlock &&
                (!verified || active.latestSample.imuTimeoutHistory.length > 0) &&
                active.latestSample.imuTimeoutActive ===
                  (scenario === 'imu-timeout-active'
                    ? true
                    : scenario === 'imu-timeout-unconfirmed' || noSafetyProtocol
                      ? null
                      : false)))
          );
        });
        const active = state.activeConnection!;
        const selected = requests.filter((frame) =>
          topology === 'direct' ? frame[0] !== 34 : frame[0] === 34 && frame[1] === 42
        );
        const commands = selected.map((frame) => (topology === 'direct' ? frame : frame.slice(2)));
        const masks = () =>
          requests
            .filter((frame) =>
              topology === 'direct' ? frame[0] === 36 : frame[0] === 34 && frame[1] === 42 && frame[2] === 36
            )
            .map((frame) => (topology === 'direct' ? frame : frame.slice(2)))
            .filter((frame) => frame[2] === 33)
            .map((frame) => [Buffer.from(frame).readUInt32BE(4), Buffer.from(frame).readUInt32BE(8)]);
        if (scenario === 'invalid-core') {
          assert.equal(active.connectionIssue?.code, 'unsupported_refloat');
          assert.equal(active.connectionIssue.refloatCompatibility?.reportedVersion, release);
          assert.equal(active.refloatSupport, null);
          assert.equal(active.activeSession, null);
          assert.deepEqual(masks(), [[coreMask, 0]]);
          assert.ok(commands.every((frame) => (frame[0] ?? Infinity) < 92));
          return;
        }
        assert.deepEqual(active.refloatSupport, {
          mode: verified ? 'verified' : 'limited',
          alertHistorySupported: verified,
        });
        assert.equal(active.firmware?.vescVersion, board.firmware.version);
        assert.equal(active.firmware?.accessMode, 'readWrite');
        assert.equal(active.firmware?.packageVersion, release);
        assert.equal(active.refloatConfiguration?.packageVersion, scenario === 'unavailable-schema' ? null : release);
        const configurationAvailable = scenario !== 'unavailable-schema' && scenario !== 'unknown-state';
        const canWrite = configurationAvailable && safetyBlock === null;
        assert.equal(active.refloatConfiguration?.writable, configurationAvailable && !readOnly);
        assert.equal(
          active.refloatConfiguration?.tuneApplySupported,
          !halfSwitch && !readOnly && scenario !== 'unavailable-schema'
        );
        assert.equal(active.refloatConfiguration?.ridingTuneApplySupported, verified && !halfSwitch && !readOnly);
        assert.equal(
          active.refloatConfiguration?.writeBlockReason,
          scenario === 'unavailable-schema' ? 'loading' : scenario === 'unknown-state' ? 'stateUnknown' : safetyBlock
        );
        assert.equal(active.latestSample?.speedKph, 4);
        assert.equal(active.latestSample?.firmwareFault, null);
        assert.equal(active.latestSample?.fatalErrorLatched, verified ? true : null);
        if (scenario !== 'unknown-state')
          assert.equal(
            active.latestSample?.imuTimeoutActive,
            scenario === 'imu-timeout-active'
              ? true
              : canWrite || scenario === 'riding' || scenario === 'invalid-current'
                ? false
                : null
          );
        if (verified) {
          assert.notEqual(masks()[0]?.[0], coreMask);
          assert.ok(commands.some((frame) => frame[0] === 36 && frame[2] === 35));
        } else {
          assert.deepEqual(masks().slice(0, 3), [
            [coreMask, 0],
            [numericMask, 0],
            [0, slowMask],
          ]);
          assert.equal(masks()[3]?.[0], scenario === 'optional-failure' ? coreMask : coreMask | numericMask);
        }
        const expectedGains: number[] = [];
        const readDefaults = connected.request('refloat.configuration.read', { source: 'default' });
        if (scenario === 'unavailable-schema') await assert.rejects(readDefaults, denied);
        else assert.equal((await readDefaults).identity.packageVersion, release);
        if (scenario === 'unknown-state') {
          assert.equal(active.latestSample?.rideState, 'unknown');
          assert.equal(active.latestSample?.ridingElapsedMs, 0);
          await assert.rejects(connected.request('refloat.configuration.read', { source: 'current' }), denied);
        } else if (scenario !== 'unavailable-schema') {
          const current = await connected.request('refloat.configuration.read', { source: 'current' });
          if (betaSchema) {
            assert.equal(current.identity.schemaFingerprint, board.refloatConfiguration.fingerprint);
            assert.equal(current.identity.wireSignature, 421162011);
          }
          if (scenario === 'invalid-current') {
            assert.equal(current.values.startup_delay_switch_half?.value, 65535);
            await assert.rejects(
              connected.request('refloat.configuration.write', {
                packageVersion: current.identity.packageVersion,
                schemaFingerprint: current.identity.schemaFingerprint,
                wireSignature: current.identity.wireSignature,
                baseRevision: current.revision,
                values: { ...current.values, startup_delay_switch_half: { type: 'integer', value: 1000 } },
              }),
              denied
            );
            assert.ok(requests.every((frame) => (frame[0] === 34 ? frame[2] : frame[0]) !== 95));
            return;
          }
          const values: typeof current.values = {};
          let cursor: string | null = null;
          do {
            const page: RefloatConfigurationSchemaPage = await connected.request('refloat.configuration.schema', {
              cursor,
            });
            for (const field of page.fields) {
              if (field.tunable) values[field.name] = current.values[field.name]!;
            }
            cursor = page.nextCursor;
          } while (cursor !== null);
          const tune = await connected.request('refloat.tune.create', {
            name: 'Configuration snapshot',
            description: null,
            identity: current.identity,
            sourceRevision: current.revision,
            values,
          });
          assert.equal(tune.identity.packageVersion, release);
          const kp = current.values.kp;
          assert.ok(kp?.type === 'double');
          expectedGains.push(kp.value);
          const edited = {
            packageVersion: current.identity.packageVersion,
            schemaFingerprint: current.identity.schemaFingerprint,
            wireSignature: current.identity.wireSignature,
            baseRevision: current.revision,
            values: { ...current.values, kp: { type: 'double' as const, value: kp.value + 1 } },
          };
          const tuneRequest = {
            tuneId: tune.tuneId,
            expectedRevision: tune.revision,
            baseRevision: current.revision,
          };
          if (halfSwitch && canWrite) {
            assert.equal(current.identity.wireSignature, 1515515682);
            assert.equal(current.identity.schemaFingerprint, board.refloatConfiguration.fingerprint);
            assert.deepEqual(current.values.startup_delay_switch_half, { type: 'integer', value: 0 });
            if (diagnosticRoot) {
              const saved = state.savedDevices.find((device) => device.savedDeviceId === active.savedDeviceId)!;
              await connected.request('savedDevice.update', {
                savedDeviceId: saved.savedDeviceId,
                expectedRevision: saved.revision,
                customDisplayName: 'Board Red',
              });
              await connected.request('diagnostics.report', { tuneUnavailable: 'write_blocked', tuneId: tune.tuneId });
              const { incidents } = await connected.request('diagnostics.list', {});
              const prepared = await connected.request('diagnostics.prepare', { incidentId: incidents[0]!.incidentId });
              const path = join(diagnosticRoot, 'Diagnostics', 'float-view-diagnostics-0.zip');
              execFileSync('unzip', ['-t', path]);
              const read = (file: string) =>
                execFileSync('unzip', ['-p', path, file], { encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 });
              assert.equal(read('report.md'), prepared.summary);
              const manifest = JSON.parse(read('manifest.json'));
              const snapshot = manifest.current.snapshot;
              const connection = manifest.current.connections[snapshot.connectionIndex];
              assert.equal(connection.boardName, 'Board Red');
              assert.equal(connection.savedDeviceId, saved.savedDeviceId);
              assert.equal(connection.boardId, saved.deviceHistoryId);
              assert.equal(connection.gitHash, Buffer.from(info.slice(48, 52)).toString('hex'));
              assert.equal(connection.schema.source, 'board');
              assert.equal(connection.schema.recognizedIdentity, false);
              assert.equal(connection.schema.fingerprint, current.identity.schemaFingerprint);
              assert.equal(connection.schema.wireSignature, 1515515682);
              assert.equal(connection.schema.comparison.referenceSignature, 421162011);
              assert.equal(connection.schema.comparison.referenceVersion, '1.3.2');
              assert.deepEqual(connection.schema.comparison.added, {
                count: 1,
                names: ['startup_delay_switch_half'],
                truncated: false,
              });
              assert.equal(connection.schema.comparison.reordered.count, 0);
              assert.equal(snapshot.current.values.startup_delay_switch_half, 0);
              assert.equal(snapshot.tunes.items[0].tuneId, tune.tuneId);
              assert.equal(snapshot.tunes.items[0].compatible, true);
              assert.equal(connection.tuneApplyBlock, 'unverified_firmware');
              assert.equal(connection.writeEligible, true);
              const rows = read('events.jsonl')
                .trim()
                .split('\n')
                .map((line) => JSON.parse(line));
              assert.ok(
                rows.some((r) => r.selection?.tune_id === tune.tuneId && r.facts.write_block === 'unverified_firmware')
              );
              assert.ok(requests.every((frame) => (frame[0] === 34 ? frame[2] : frame[0]) !== 95));
            }
            await assert.rejects(connected.request('refloat.tune.apply', tuneRequest), denied);
            const expected = board.refloatConfiguration.respond(Uint8Array.of(93, 0), true)!;
            const delay = { type: 'integer' as const, value: 1000 };
            const draft = { ...current.values, startup_delay_switch_half: delay };
            const written = await connected.request('refloat.configuration.write', { ...edited, values: draft });
            assert.deepEqual(written.values, draft);
            assert.ok(written.revision > current.revision);
            await assert.rejects(connected.request('refloat.configuration.write', edited));
            const traffic = requests.map((frame) => (frame[0] === 34 ? frame.slice(2) : frame));
            const writes = traffic.filter((frame) => frame[0] === 95);
            assert.equal(writes.length, 1);
            expected[0] = 95;
            expected.set([0x03, 0xe8], 284);
            assert.equal(expected.length, 286);
            assert.deepEqual(writes[0], [...expected]);
            assert.ok(traffic.slice(traffic.indexOf(writes[0]!) + 1).some((frame) => frame[0] === 93));
            expectedGains.push(kp.value);
          } else if (!canWrite) {
            await assert.rejects(connected.request('refloat.configuration.write', edited), denied);
            await assert.rejects(connected.request('refloat.tune.apply', tuneRequest), denied);
          } else {
            const written = await connected.request('refloat.configuration.write', edited);
            assert.equal(written.values.kp?.value, kp.value + 1);
            const tuned = await connected.request('refloat.tune.apply', {
              ...tuneRequest,
              baseRevision: written.revision,
            });
            assert.equal(tuned.values.kp?.value, kp.value);
            expectedGains.push(kp.value + 1, kp.value);
          }
        }
        if (scenario === 'bad-lighting' || scenario === 'unknown-state') {
          if (scenario === 'bad-lighting') assert.equal(active.refloatControls?.lightingAvailable, false);
          for (const control of ['leds', 'headlights'] as const)
            await assert.rejects(connected.request('refloat.control.set', { control, enabled: false }), denied);
        } else {
          for (const [control, field] of [
            ['headlights', 'headlightsEnabled'],
            ['leds', 'ledsEnabled'],
          ] as const) {
            await connected.waitForState((next) => {
              const controls = next.activeConnection?.refloatControls;
              return (
                controls?.lightingWritable === true &&
                controls.pendingAction === null &&
                (!verified || controls.status === 'ready')
              );
            });
            const result = await connected.request('refloat.control.set', { control, enabled: false });
            assert.equal(result[field], false);
          }
        }
        if (verified) {
          await connected.request('refloat.fatalError.clear', {});
          await connected.waitForState((next) => next.activeConnection?.latestSample?.fatalErrorLatched === false);
        } else {
          for (const control of ['package', 'flywheel'] as const)
            await assert.rejects(connected.request('refloat.control.set', { control, enabled: false }), denied);
          await assert.rejects(connected.request('refloat.fatalError.clear', {}), denied);
          await assert.rejects(connected.request('controller.shutdown', {}), denied);
          await assert.rejects(
            connected.request('refloat.remoteTilt.input', {
              gestureId: '00000000-0000-4000-8000-000000000001',
              phase: 'begin',
              input: 0,
            }),
            denied
          );
        }
        const sessionId = active.activeSession?.sessionId;
        assert.ok(sessionId);
        await connected.waitForState((next) => (next.activeConnection?.latestSample?.sequence ?? 0) >= 2);
        await connected.request('device.disconnect', {});
        const saved = await connected.request('session.get', { sessionId });
        assert.ok(saved.snapshot.committedSampleSequence > 0);
        assert.equal(saved.tuneCount, expectedGains.length);
        const history = await connected.sessionData({
          kind: 'tuneHistory',
          sessionId,
          snapshot: saved.snapshot,
          range: { startElapsedMs: 0, endElapsedMs: saved.snapshot.committedElapsedMs },
          limit: 3,
        });
        assert.equal(history.kind, 'tuneHistory');
        if (history.kind === 'tuneHistory')
          assert.deepEqual(
            history.tunes.map((t) => t.settings.find((s) => s.name === 'kp')?.value),
            expectedGains
          );
        const contexts = await connected.sessionData({
          kind: 'connectionContexts',
          sessionId,
          snapshot: saved.snapshot,
          range: { startElapsedMs: 0, endElapsedMs: saved.summary.totalElapsedMs },
          limit: 64,
        });
        assert.equal(contexts.kind === 'connectionContexts' && contexts.contexts[0]?.context.refloatVersion, release);
        if (release === '1.4.0-beta1') {
          const reconnectStart = requests.length;
          const firstProbeCount = masks().filter(([mask]) => mask === coreMask).length;
          await connected.request('device.connect', { deviceId: active.deviceId, trackingMode: 'guest' });
          const reconnected = await connected.waitForState(
            (next) =>
              next.activeConnection?.refloatSupport?.mode === 'limited' &&
              next.activeConnection.refloatConfiguration?.currentLoaded === true &&
              next.activeConnection.refloatControls?.lightingAvailable === true
          );
          assert.equal(reconnected.activeConnection?.activeSession, null);
          assert.equal(masks().filter(([mask]) => mask === coreMask).length, firstProbeCount + 1);
          assert.ok(requests.slice(reconnectStart).every((frame) => (frame[0] === 34 ? frame[2] : frame[0]) !== 92));
          await connected.request('device.disconnect', {});
        }
        const lightingMasks = requests
          .map((frame) => (frame[0] === 34 ? frame.slice(2) : frame))
          .filter((frame) => frame[0] === 36 && frame[2] === 20)
          .map((frame) => Buffer.from(frame).readUInt32BE(3));
        assert.deepEqual(
          lightingMasks,
          scenario === 'unknown-state' || scenario === 'bad-lighting'
            ? [0]
            : release === '1.4.0-beta1'
              ? [0, 2, 1, 0]
              : [0, 2, 1]
        );
        for (const frame of requests) {
          const command = frame[0] === 34 ? frame.slice(2) : frame;
          assert.ok(![13, 35, 156].includes(command[0]!));
          if (!canWrite) assert.notEqual(command[0], 95);
          if (command[0] === 36 && !verified)
            assert.ok(
              (scenario === 'unavailable-schema' || readOnly ? [0, 20, 33] : [0, 20, 33, 35]).includes(command[2]!),
              `unverified Refloat request: ${command}`
            );
          if (scenario === 'unknown-state' && command[0] === 93) assert.fail('Current read without confirmed mode');
        }
      } finally {
        client?.close();
        await target.stop();
        if (diagnosticRoot) rmSync(diagnosticRoot, { recursive: true, force: true });
      }
    });
  }
}
