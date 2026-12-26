import { permissionInventory } from '../../../backend-mock/permissions';
import { describe, expect, it, vi } from 'vitest';
import type { AppState } from '$lib/backend/contract';
import { RequestFailureReporter } from './request-failures';
import { ApiClient, ApiProtocolError, ApiRequestTimeoutError } from './client';

type Listener = (event: { data?: unknown }) => void;

class FakeWebSocket {
  readyState = 1;
  readonly sent: string[] = [];
  private listeners = new Map<string, Set<Listener>>();

  addEventListener(type: string, listener: Listener) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.emit('close', {});
  }
  receive(message: unknown) {
    this.emit('message', { data: JSON.stringify(message) });
  }
  receiveRaw(data: string) {
    this.emit('message', { data });
  }
  private emit(type: string, event: { data?: unknown }) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

function setup() {
  const socket = new FakeWebSocket();
  return { socket, client: new ApiClient(socket as unknown as WebSocket, 20, new RequestFailureReporter()) };
}

describe('ApiClient', () => {
  it.each(['refloat.configuration.write', 'refloat.tune.apply', 'bms.configuration.write'] as const)(
    'waits for both stages of %s and still bounds a missing reply',
    async (method) => {
      vi.useFakeTimers();
      const socket = new FakeWebSocket();
      const client = new ApiClient(socket as unknown as WebSocket, undefined, new RequestFailureReporter());
      try {
        const result = client.request(method, {} as never);
        vi.advanceTimersByTime(7_000);
        socket.receive({ id: 1, result: { revision: 2 } });
        await expect(result).resolves.toEqual({ revision: 2 });

        const missing = client.request(method, {} as never);
        vi.advanceTimersByTime(8_000);
        await expect(missing).rejects.toBeInstanceOf(ApiRequestTimeoutError);
        expect(socket.sent.filter((raw) => JSON.parse(raw).method === method)).toHaveLength(2);
      } finally {
        client.close();
        vi.useRealTimers();
      }
    }
  );

  it.each([
    ['bluetooth.requestPermission', 35_000],
    ['permissions.recover', 35_000],
    ['refloat.control.set', 5_000],
    ['refloat.fatalError.clear', 5_000],
    ['refloat.configuration.read', 5_000],
    ['refloat.tune.refresh', 5_000],
    ['bms.configuration.read', 5_000],
    ['refloat.configuration.open', 61_000],
    ['bms.configuration.open', 61_000],
    ['speedCalibration.start', 6_000],
    ['speedCalibration.apply', 11_000],
    ['refloat.remoteTilt.input', 500],
  ] as const)('bounds %s independently of the socket timeout', async (method, deadline) => {
    vi.useFakeTimers();
    const { client } = setup();
    try {
      const result = client.request(method, {} as never);
      const settled = vi.fn();
      void result.then(settled, settled);
      await vi.advanceTimersByTimeAsync(deadline - 1);
      expect(settled).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      await expect(result).rejects.toBeInstanceOf(ApiRequestTimeoutError);
    } finally {
      client.close();
      vi.useRealTimers();
    }
  });

  it('sends the small request envelope and resolves exactly once', async () => {
    const { socket, client } = setup();
    const result = client.request('state.get', {});
    expect(JSON.parse(socket.sent[0])).toEqual({ id: 1, method: 'state.get', params: {} });
    socket.receive({ id: 1, result: { revision: 3, permissions: permissionInventory('ios') } });
    socket.receive({ id: 1, result: { revision: 4, permissions: permissionInventory('ios') } });
    await expect(result).resolves.toMatchObject({ revision: 3 });
    client.close();
  });

  it('exposes stable string errors', async () => {
    const { socket, client } = setup();
    const result = client.request('state.get', {});
    socket.receive({ id: 1, error: { code: 'invalid_state', message: 'Not ready' } });
    await expect(result).rejects.toEqual(expect.objectContaining({ code: 'invalid_state', message: 'Not ready' }));
    client.close();
  });

  it('translates generic write errors while retaining their original diagnostic envelope', async () => {
    const { socket, client } = setup();
    const result = client.request('refloat.configuration.write', {} as never);
    const error = { code: 'invalid_state', message: 'Backend state does not permit the operation' };
    socket.receive({ id: 1, error });
    await expect(result).rejects.toMatchObject({ code: 'invalid_state', error, method: 'refloat.configuration.write' });
    await expect(result).rejects.toThrow('read current values');
    await expect(result).rejects.not.toThrow('Backend state');
    client.close();
  });

  it('publishes authoritative state events and supports unsubscribe', () => {
    const { socket, client } = setup();
    const revisions: number[] = [];
    const unsubscribe = client.onStateChanged((state) => revisions.push(state.revision));
    socket.receive({
      event: 'state.changed',
      data: { revision: 1, permissions: permissionInventory('ios') } as AppState,
    });
    unsubscribe();
    socket.receive({
      event: 'state.changed',
      data: { revision: 2, permissions: permissionInventory('ios') } as AppState,
    });
    expect(revisions).toEqual([1]);
    client.close();
  });

  it('rejects pending work on close, timeout, and invalid messages', async () => {
    const closed = setup();
    const closedResult = closed.client.request('state.get', {});
    closed.socket.close();
    await expect(closedResult).rejects.toBeInstanceOf(ApiProtocolError);

    const timed = setup();
    await expect(timed.client.request('state.get', {})).rejects.toMatchObject({
      name: 'ApiRequestTimeoutError',
      method: 'state.get',
      message: 'Backend request timed out: state.get',
    });
    expect(new ApiRequestTimeoutError('state.get')).toBeInstanceOf(ApiProtocolError);

    const malformed = setup();
    const malformedResult = malformed.client.request('state.get', {});
    malformed.socket.receiveRaw('{');
    await expect(malformedResult).rejects.toThrow('invalid JSON');
  });

  it('measures incoming control messages as UTF-8 bytes', async () => {
    const { socket, client } = setup();
    const result = client.request('state.get', {});
    socket.receiveRaw('😀'.repeat(16_385));
    await expect(result).rejects.toThrow('oversized message');
  });
});

it('closes malformed permission inventories and notifies closure once', async () => {
  const { client, socket } = setup();
  let closed = 0;
  client.onClosed(() => closed++);
  const pending = client.request('state.get', {});
  socket.receive({ id: 1, result: { revision: 1, permissions: [{ permission: 'arbitrary' }] } });
  await expect(pending).rejects.toThrow('invalid permission inventory');
  client.close();
  expect(closed).toBe(1);
});

it('rejects malformed checkpoints and accepts an empty process checkpoint', async () => {
  const valid = setup();
  const empty = valid.client.request('uiState.get', {});
  valid.socket.receive({ id: 1, result: null });
  await expect(empty).resolves.toBeNull();
  valid.client.close();
  const malformed = setup();
  const pending = malformed.client.request('uiState.get', {});
  malformed.socket.receive({ id: 1, result: { version: 2, route: { kind: 'settings' }, live: null, surface: null } });
  await expect(pending).rejects.toThrow('invalid UI checkpoint');
  expect(malformed.client.isOpen).toBe(false);
});

it('reports bounded delivery timings at most once per ten seconds without revising state', async () => {
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const { socket, client } = setup();
  const state = { revision: 1, permissions: permissionInventory('ios') } as AppState;
  try {
    socket.receive({ event: 'state.changed', data: state });
    expect(socket.sent).toHaveLength(0);
    now = 10000;
    socket.receive({ event: 'state.changed', data: state });
    expect(socket.sent).toHaveLength(1);
    const report = JSON.parse(socket.sent[0]!);
    expect(report.method).toBe('diagnostics.report');
    expect(report.params.snapshots).toBe(2);
    expect(report.params.max_delivery_gap_ms).toBe(10000);
    socket.receive({ id: report.id, error: { code: 'unavailable', message: 'Unavailable' } });
    await Promise.resolve();
    expect(client.isOpen).toBe(true);
    now = 10001;
    socket.receive({ event: 'state.changed', data: state });
    expect(socket.sent).toHaveLength(1);
  } finally {
    client.close();
    clock.mockRestore();
  }
});

it.each(['arbitrary', undefined, 42])('rejects invalid configuration write readiness %s', async (reason) => {
  const { client, socket } = setup();
  const pending = client.request('refloat.configuration.open', {});
  socket.receive({
    id: 1,
    result: { writeBlockReason: reason, tuneApplySupported: false, ridingTuneApplySupported: false },
  });
  await expect(pending).rejects.toThrow('invalid configuration write readiness');
  expect(client.isOpen).toBe(false);
});

it('rejects a riding Tune capability without Tune application support', async () => {
  const { client, socket } = setup();
  const pending = client.request('refloat.configuration.open', {});
  socket.receive({
    id: 1,
    result: { writeBlockReason: null, tuneApplySupported: false, ridingTuneApplySupported: true },
  });
  await expect(pending).rejects.toThrow('invalid configuration write readiness');
});

it.each([
  { received: 0, total: 400 },
  { received: 100, total: 99 },
  { received: 1, total: 32769 },
  { received: 1.5, total: 400 },
])('rejects invalid schema download progress %o', async (schemaDownload) => {
  const { client, socket } = setup();
  const pending = client.request('refloat.configuration.open', {});
  socket.receive({
    id: 1,
    result: {
      availability: 'loading',
      pendingOperation: 'schema',
      schemaDownload,
      writeBlockReason: 'loading',
      tuneApplySupported: false,
      ridingTuneApplySupported: false,
    },
  });
  await expect(pending).rejects.toThrow('invalid configuration write readiness');
});
