import assert from 'node:assert/strict';
import type { BackendMethod } from '../../frontend/src/lib/backend/contract.ts';
import type { SessionDataKind } from '../../frontend/src/lib/backend/session-data.ts';
import type { ConformanceClient } from './client.ts';

// Each scenario must observe a successful response for every method it owns.
// Rejections and timeouts do not establish that a method is implemented.
type Operation = BackendMethod | SessionDataKind;
const scenarios = {
  'diagnostics.list': 'initialConnection',
  'diagnostics.capture': 'initialConnection',
  'diagnostics.prepare': 'initialConnection',
  'diagnostics.export': 'diagnosticReport',
  'diagnostics.clear': 'initialConnection',
  'diagnostics.uiError': 'diagnosticReport',
  'state.get': 'initialConnection',
  'uiState.get': 'initialConnection',
  'uiState.set': 'initialConnection',
  'diagnostics.report': 'initialConnection',
  'permissions.recover': 'settingsPresentation',
  'bluetooth.requestPermission': 'initialConnection',
  'bluetooth.scan': 'initialConnection',
  'speedCalibration.start': 'speedCalibration',
  'speedCalibration.finish': 'speedCalibration',
  'speedCalibration.cancel': 'speedCalibration',
  'speedCalibration.apply': 'speedCalibration',
  'location.requestPermission': 'productMethods',
  'location.openSettings': 'settingsPresentation',
  'device.connect': 'productMethods',
  'device.selectController': 'controllerSelection',
  'session.end': 'productMethods',
  'session.extendPause': 'rideContinuity',
  'device.disconnect': 'productMethods',
  'controller.shutdown': 'idleControls',
  'refloat.control.set': 'idleControls',
  'refloat.fatalError.clear': 'idleControls',
  'refloat.remoteTilt.input': 'remoteTilt',
  'refloat.configuration.draft.get': 'productMethods',
  'refloat.configuration.draft.set': 'productMethods',
  'refloat.configuration.open': 'productMethods',
  'refloat.configuration.schema': 'productMethods',
  'refloat.configuration.read': 'productMethods',
  'refloat.configuration.write': 'refloatSettings',
  'bms.configuration.open': 'bmsConfiguration',
  'bms.configuration.schema': 'bmsConfiguration',
  'bms.configuration.read': 'bmsConfiguration',
  'bms.configuration.write': 'bmsConfiguration',
  'refloat.tune.list': 'productMethods',
  'refloat.tune.refresh': 'productMethods',
  'refloat.tune.get': 'productMethods',
  'refloat.tune.preview': 'productMethods',
  'refloat.tune.capture': 'productMethods',
  'refloat.tune.create': 'productMethods',
  'refloat.tune.update': 'productMethods',
  'refloat.tune.delete': 'productMethods',
  'refloat.tune.apply': 'refloatSettings',
  'savedDevice.update': 'productMethods',
  'savedDevice.delete': 'controllerSelection',
  'announcements.openVoiceSettings': 'settingsPresentation',
  'announcements.history': 'initialConnection',
  'announcements.test': 'initialConnection',
  'settings.update': 'initialConnection',
  'boardProfile.get': 'productMethods',
  'boardProfile.update': 'productMethods',
  'session.list': 'productMethods',
  'session.marker.add': 'productMethods',
  'session.get': 'productMethods',
  'app.export': 'appTransfer',
  'app.clear': 'appTransfer',
  'session.export': 'productMethods',
  'session.export.status': 'boardExport',
  'session.export.cancel': 'boardExport',
  'session.delete': 'productMethods',
  'session.prune.preview': 'productMethods',
  'session.prune.resume': 'interruptedPrune',
  'session.prune.start': 'productMethods',
  'session.prune.cancel': 'activePrune',

  // Authenticated session-data requests share the published snapshot checks.
  series: 'productMethods',
  samples: 'productMethods',
  events: 'productMethods',
  locations: 'productMethods',
  markers: 'productMethods',
  tuneHistory: 'productMethods',
  connectionContexts: 'productMethods',
  rideTime: 'productMethods',
  rideStats: 'productMethods',
} as const satisfies Record<Operation, string>;

type Scenario = (typeof scenarios)[Operation];

const remaining = new Set<Scenario>(Object.values(scenarios));

export function assertMethodCoverage(scenario: Scenario, client: ConformanceClient) {
  const missing = (Object.keys(scenarios) as Operation[]).filter(
    (method) => scenarios[method] === scenario && !client.hasSuccessfulResponse(method)
  );
  assert.deepEqual(missing, [], `${scenario} missing successful responses for ${missing.join(', ')}`);
  remaining.delete(scenario);
}

// Only the combined run requires every scenario. Focused runs check their own assignments.
export function assertAllScenariosRan() {
  assert.deepEqual([...remaining], [], 'Missing contract coverage scenarios');
}
