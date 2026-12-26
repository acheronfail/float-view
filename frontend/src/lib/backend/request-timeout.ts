import board from '../../../../backends/core/backend-service/src/board-timeouts.json' with { type: 'json' };
import type { BackendMethod } from './contract.ts';

export const DEFAULT_REQUEST_MS = 5_000;

// Service budgets include queueing. Leave a further second for loopback and delivery.
const boardOperations: Partial<Record<BackendMethod, number>> = {
  'refloat.control.set': board.singleRequest,
  'refloat.fatalError.clear': board.singleRequest,
  'refloat.configuration.read': board.singleRequest,
  'refloat.tune.refresh': board.singleRequest,
  'bms.configuration.read': board.singleRequest,
  'refloat.configuration.write': board.verifiedWrite,
  'refloat.tune.apply': board.verifiedWrite,
  'bms.configuration.write': board.verifiedWrite,
  'refloat.configuration.open': board.schemaDownload,
  'bms.configuration.open': board.schemaDownload,
  'speedCalibration.start': board.calibrationStart,
  'speedCalibration.apply': board.calibrationApply,
};

export function requestTimeoutMs(method: BackendMethod, fallback = DEFAULT_REQUEST_MS): number {
  switch (method) {
    // Remote Tilt only waits for acceptance. Stale input must expire promptly.
    case 'refloat.remoteTilt.input':
      return 500;
    // Permission prompts may wait for a person to respond.
    case 'bluetooth.requestPermission':
    case 'permissions.recover':
    case 'location.requestPermission':
    case 'location.openSettings':
      return Math.max(35_000, fallback);
  }
  const budget = boardOperations[method];
  return budget === undefined ? fallback : Math.max(budget + 1_000, fallback);
}
