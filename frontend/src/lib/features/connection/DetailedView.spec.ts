import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import type { AppState } from '$lib/backend/contract';
import { MockBackend } from '../../../../backend-mock/api-v1';
import DetailedView from './DetailedView.svelte';

const { state } = vi.hoisted(() => ({
  state: {
    snapshot: null as AppState | null,
    settings: { unitPreferences: { speed: 'metric', distance: 'metric', elevation: 'metric', temperature: 'metric' } },
  },
}));
vi.mock('$lib/backend/state.svelte', () => ({ backendState: state }));

function connected(can: boolean, trackingMode: 'guest' | 'saved' = 'guest') {
  const backend = new MockBackend();
  backend.handle({ id: 1, method: 'bluetooth.scan', params: {} });
  backend.handle({ id: 2, method: 'device.connect', params: { deviceId: 'mock-board', trackingMode } });
  if (can) backend.simulateCanReady(1);
  state.snapshot = (backend.handle({ id: 3, method: 'state.get', params: {} }) as { result: AppState }).result;
}

describe('active session summary', () => {
  it('keeps guest telemetry visible without an empty session section', () => {
    connected(false);
    const body = render(DetailedView).body;
    expect(body).toContain('aria-label="Board state"');
    expect(body).not.toContain('aria-label="Active session"');
  });

  it('shows six saved ride metrics and keeps unavailable readings distinct from zero', () => {
    connected(false, 'saved');
    const session = state.snapshot!.activeConnection!.activeSession!;
    session.maxSpeedMps = null;
    session.maxDutyCycle = 0;
    const summary = render(DetailedView).body.split('aria-label="Active session"')[1]?.split('</section>')[0];
    expect(summary).toBeDefined();
    expect(summary?.match(/<dt /g)).toHaveLength(6);
    for (const label of ['Samples', 'Ride time', 'Total time', 'Distance', 'Max speed', 'Max duty']) {
      expect(summary).toContain(`${label}:`);
    }
    expect(summary).toContain('—');
    expect(summary).toContain('0.0%');
  });
});

describe('detailed firmware information', () => {
  it('shows a separate Bluetooth gateway for CAN connections', () => {
    connected(true);
    const body = render(DetailedView).body;
    expect(body).toContain('Motor controller firmware');
    expect(body).toContain('Thor300');
    expect(body).toContain('CAN 1');
    expect(body).toContain('Bluetooth gateway');
    expect(body).toContain('VESC Express T');
    expect(body).toContain('Firmware name:');
    expect(body).toContain('Stable');
  });

  it('shows firmware once for a direct Bluetooth controller', () => {
    connected(false);
    const body = render(DetailedView).body;
    const firmware = state.snapshot!.activeConnection!.firmware!;
    const section = body.split('aria-label="Firmware"')[1]?.split('</section>')[0];
    expect(section).toContain(firmware.vescVersion);
    expect(section).toContain(firmware.packageVersion);
    expect(section).toContain('Read/write');
    expect(body).not.toContain('Bluetooth gateway');
    expect(body).not.toContain('Motor controller firmware');
  });

  it('distinguishes test releases and handles unavailable gateway identity', () => {
    connected(true);
    state.snapshot!.activeConnection!.transportFirmware!.testVersion = 7;
    expect(render(DetailedView).body).toContain('Test version 7');
    state.snapshot!.activeConnection!.transportFirmware = null;
    expect(render(DetailedView).body).not.toContain('Bluetooth gateway');
  });
});
