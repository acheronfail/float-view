import { freshBmsSnapshot } from './bms';
import { bmsMeasuredCurrent, reportsCharging } from './charging';
import type { ActiveConnection, BatteryEstimate, BatteryWarning } from '$lib/backend/contract';

export function bmsReadings(
  board:
    | Pick<ActiveConnection, 'state' | 'bms' | 'batteryEstimate' | 'currentLimits' | 'bmsHighCell'>
    | null
    | undefined,
  now: number
) {
  if (board?.state !== 'ready') return null;
  const snapshot = freshBmsSnapshot(board.bms, now);
  if (!snapshot) return null;
  const { cellVoltagesV: cells, totalVoltageV: total, status } = snapshot;
  const count = board.currentLimits?.batterySeriesCells;
  const sum = cells.reduce((a, b) => a + b, 0);
  // Allow independent pack measurement and cell rounding, but reject a
  // missing series group or internally inconsistent pack for substitution.
  const coherent =
    board.batteryEstimate.unavailableReason !== 'series_mismatch' &&
    (count == null || cells.length === count) &&
    (board.batteryEstimate.seriesCount == null || cells.length === board.batteryEstimate.seriesCount) &&
    cells.length > 0 &&
    cells.every((v) => Number.isFinite(v) && v > 0) &&
    Number.isFinite(total) &&
    total > 0 &&
    Number.isFinite(sum) &&
    Math.abs(total - sum) <= sum * 0.01;
  const number = board.bmsHighCell;
  const highCell = number != null && cells[number - 1] != null ? { number, volts: cells[number - 1]! } : null;
  return {
    pack: coherent ? { volts: total, average: sum / cells.length } : null,
    current: bmsMeasuredCurrent(snapshot),
    charging: reportsCharging(status),
    highCell,
    overcurrent: status === 'FLT_CHG_OC' || status === 'FLT_CHG_OC | BAL',
  };
}

export type BmsReadings = ReturnType<typeof bmsReadings>;

export function batteryWarningLabel(warning: BatteryWarning | null | undefined, bms?: BmsReadings, compact = false) {
  const labels = [];
  if (bms?.overcurrent) labels.push(compact ? 'Charge OC' : 'Charge overcurrent');
  if (bms?.highCell) labels.push(compact ? `C${bms.highCell.number} high` : `Cell ${bms.highCell.number} high`);
  if (warning === 'overVoltage') labels.push(compact ? 'VESC high' : 'High controller voltage');
  if (warning === 'low') labels.push(compact && labels.length ? 'VESC low' : 'Battery low');
  return labels.join(' · ') || null;
}

/** Round once, identically for text, gauge and accessibility. No estimation here. */
export function estimatedBatteryPercent(estimate: BatteryEstimate | null | undefined): number | null {
  return estimate?.level == null ? null : Math.round(estimate.level * 100);
}

/** Select display data only; the service remains the estimator. */
export function batteryPresentation(
  estimate: BatteryEstimate | null | undefined,
  reported: number | null | undefined,
  savedBoard: boolean
) {
  const estimated = estimatedBatteryPercent(estimate);
  const needsSetup = estimated == null && savedBoard && estimate?.unavailableReason === 'not_configured';
  const validReported = reported != null && Number.isFinite(reported) && reported >= 0 && reported <= 1;
  const percent = estimated ?? (needsSetup && validReported ? Math.round(reported * 100) : null);
  return {
    percent,
    needsSetup,
    label: needsSetup ? 'Controller-reported battery level' : 'Estimated battery level',
  };
}
