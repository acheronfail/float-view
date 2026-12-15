import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import type { PermissionRow } from '$lib/backend/contract';
import { APP_HEADER_CONTEXT } from '$lib/app/header';
import HomeView from './HomeView.svelte';

const { state } = vi.hoisted(() => ({
  state: {
    status: 'connected',
    busy: false,
    error: null,
    scanError: null as string | null,
    permissionBusy: false,
    scanPermissionPending: false,
    snapshot: {
      permissions: [] as PermissionRow[],
      bluetooth: { radio: 'powered_on', scanPermission: 'granted', connectPermission: 'granted', scanning: false },
    },
    discoveredDevices: [
      { deviceId: 'board-1', name: 'Bluetooth UART', savedDeviceId: 'saved-1', rssi: -55 },
      { deviceId: 'board-2', name: 'Another board', savedDeviceId: null, rssi: -70 },
      { deviceId: 'board-3', name: '', savedDeviceId: null, rssi: null },
    ],
    savedDevices: [{ savedDeviceId: 'saved-1', displayName: 'XRV' }],
  },
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/backend/state.svelte', () => ({ backendState: state }));

function renderDiscovery() {
  return render(HomeView, {
    context: new Map([[APP_HEADER_CONTEXT, { set: vi.fn(), clear: vi.fn() }]]),
  }).body;
}

describe('discovered board names', () => {
  it('uses the saved display name after disconnecting and keeps unsaved names', () => {
    const body = renderDiscovery();
    expect(body).toContain('XRV');
    expect(body).not.toContain('Bluetooth UART');
    expect(body).toContain('Another board');
    expect(body).toContain('board-3');
  });

  it('uses the current saved name and falls back after forgetting the board', () => {
    state.savedDevices[0].displayName = 'Renamed board';
    expect(renderDiscovery()).toContain('Renamed board');
    state.savedDevices = [];
    expect(renderDiscovery()).toContain('Bluetooth UART');
    state.savedDevices = [{ savedDeviceId: 'saved-1', displayName: 'XRV' }];
  });
});

it('explains disabled Bluetooth without showing stale boards', () => {
  state.snapshot.bluetooth.radio = 'powered_off';
  const body = renderDiscovery();
  expect(body).toContain('Bluetooth is off');
  expect(body).toContain('Turn on Bluetooth');
  expect(body).toContain('Scanning will resume automatically');
  expect(body).toContain('saved boards and sessions');
  expect(body).not.toContain('Another board');
  expect(body).not.toContain('Looking for VESC');
  state.snapshot.bluetooth.radio = 'powered_on';
  expect(renderDiscovery()).toContain('Another board');
});

it('explains first-use access and pending permission rather than claiming scan readiness', () => {
  state.snapshot.bluetooth.radio = 'unknown';
  state.snapshot.bluetooth.scanPermission = 'not_determined';
  expect(renderDiscovery()).toContain('Allow Float View to use Bluetooth when prompted');
  expect(renderDiscovery()).not.toContain('Another board');
  state.scanPermissionPending = true;
  expect(renderDiscovery()).toContain('Waiting for Bluetooth access');
  state.scanPermissionPending = false;
  state.snapshot.bluetooth.scanPermission = 'granted';
  expect(renderDiscovery()).toContain('Checking Bluetooth');
  state.snapshot.bluetooth.radio = 'powered_on';
});

it('offers a scan retry with actionable failure text and hides stale discoveries', () => {
  state.scanError = 'Scanning is temporarily unavailable.';
  const body = renderDiscovery();
  expect(body).toContain('Could not scan for boards');
  expect(body).toContain('Try scanning again');
  expect(body).not.toContain('Another board');
  expect(body).not.toContain('Keep your board nearby');
  state.scanError = null;
});

it('puts saved boards first while preserving discovery order within each group', () => {
  const original = state.discoveredDevices;
  state.discoveredDevices = [
    original[1],
    { deviceId: 'board-4', name: 'Second saved', savedDeviceId: 'saved-4', rssi: -80 },
    original[2],
    original[0],
  ];
  try {
    const cards = renderDiscovery().match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    expect(cards).toEqual([
      expect.stringContaining('Second saved'),
      expect.stringContaining('XRV'),
      expect.stringContaining('Another board'),
      expect.stringContaining('board-3'),
    ]);
    expect(cards.map((card) => card.includes('Saved board'))).toEqual([true, true, false, false]);
    expect(state.discoveredDevices[0].deviceId).toBe('board-2');
  } finally {
    state.discoveredDevices = original;
  }
});

it('explains Android location blockers with the correct recovery action', () => {
  const location: PermissionRow = {
    permission: 'location',
    status: 'notDetermined',
    action: 'requestPermission',
    guidance: 'fineLocationForScan',
    optional: false,
    pending: false,
    servicesEnabled: true,
    scan: null,
    connect: null,
    accuracy: 'unknown',
    scope: 'unknown',
    optionLabel: null,
  };
  state.snapshot.permissions = [location];
  try {
    const body = renderDiscovery();
    expect(body).toContain('Location access is needed to find boards');
    expect(body).toContain('Allow location');
    expect(body).toContain('Ride route recording stays optional');
    expect(body).not.toContain('Another board');
    location.pending = true;
    expect(renderDiscovery()).toContain('Waiting for location access');
    location.pending = false;
    location.status = 'denied';
    location.action = 'openSettings';
    expect(renderDiscovery()).toContain('Open settings');
    location.status = 'limited';
    location.accuracy = 'approximate';
    expect(renderDiscovery()).toContain('enable Precise location');
    location.status = 'granted';
    location.accuracy = 'precise';
    location.servicesEnabled = false;
    expect(renderDiscovery()).toContain('Location is off');
    location.servicesEnabled = true;
    expect(renderDiscovery()).toContain('Another board');
    location.optional = true;
    location.status = 'notDetermined';
    expect(renderDiscovery()).toContain('Another board');
  } finally {
    state.snapshot.permissions = [];
  }
});
