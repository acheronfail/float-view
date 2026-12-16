import {
  dashboardCatalog,
  MAX_DASHBOARD_BYTES,
  MAX_DASHBOARD_WIDGETS,
  type CustomDashboard,
  type DashboardReading,
  type DashboardRange,
  type DashboardSize,
  type DashboardDimensions,
  type UnitPreferences,
} from './contract.ts';

/** Metric display units, including percentages. */
export function dashboardDomain(field: DashboardReading): { bounds: DashboardRange; initial: DashboardRange } | null {
  const key = dashboardCatalog.readings[field].domain;
  if (!key) return null;
  const { bounds, initial } = dashboardCatalog.domains[key as keyof typeof dashboardCatalog.domains];
  return { bounds: { min: bounds[0]!, max: bounds[1]! }, initial: { min: initial[0]!, max: initial[1]! } };
}

export function dashboardRangeValue(
  field: DashboardReading,
  value: number,
  units: UnitPreferences,
  inverse = false
): number {
  if (field.endsWith('TempC') && units.temperature === 'imperial') {
    return inverse ? (value - 32) / 1.8 : value * 1.8 + 32;
  }
  const factor =
    (field === 'speedKph' || field === 'maxSpeedKph') && units.speed === 'imperial'
      ? 0.621371192237334
      : (field === 'distanceM' || field === 'odometerM') && units.distance === 'imperial'
        ? 1000 / 1609.344
        : 1;
  return inverse ? value / factor : value * factor;
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: Record<string, unknown>, allowed: string[]) => Object.keys(v).every((k) => allowed.includes(k));
const namedDimensions = {
  compact: { columns: 1, rows: 1 },
  medium: { columns: 2, rows: 2 },
  large: { columns: 4, rows: 2 },
} as const;
export function dashboardDimensions(size: DashboardSize): DashboardDimensions {
  return typeof size === 'string' ? namedDimensions[size] : size;
}
export function validDashboardSize(size: unknown): size is DashboardSize {
  if (typeof size === 'string') return Object.hasOwn(namedDimensions, size);
  return (
    object(size) &&
    keys(size, ['columns', 'rows']) &&
    [size.columns, size.rows].every(
      (value) => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 4
    )
  );
}
export function validCustomDashboard(value: unknown): value is CustomDashboard {
  if (
    !object(value) ||
    !keys(value, ['version', 'widgets']) ||
    value.version !== 1 ||
    !Array.isArray(value.widgets) ||
    value.widgets.length > MAX_DASHBOARD_WIDGETS ||
    new TextEncoder().encode(JSON.stringify(value)).length > MAX_DASHBOARD_BYTES
  )
    return false;
  const ids = new Set<string>();
  return value.widgets.every((w) => {
    if (
      !object(w) ||
      typeof w.id !== 'string' ||
      !/^[A-Za-z0-9._-]{1,64}$/.test(w.id) ||
      ids.has(w.id) ||
      !validDashboardSize(w.size)
    )
      return false;
    ids.add(w.id);
    if (w.kind === 'visual')
      return (
        keys(w, ['id', 'size', 'kind', 'visual']) &&
        typeof w.visual === 'string' &&
        ['speedGauge', 'battery', 'temperatures', 'footpads'].includes(w.visual)
      );
    if (w.kind === 'action')
      return (
        keys(w, ['id', 'size', 'kind', 'action']) &&
        typeof w.action === 'string' &&
        ['rideMarker', 'themeToggle'].includes(w.action)
      );
    if (w.kind === 'control')
      return (
        keys(w, ['id', 'size', 'kind', 'control']) &&
        typeof w.control === 'string' &&
        ['headlights', 'leds'].includes(w.control)
      );
    if (
      w.kind !== 'reading' ||
      !keys(w, ['id', 'size', 'kind', 'field', 'presentation', 'range']) ||
      typeof w.field !== 'string' ||
      !Object.hasOwn(dashboardCatalog.readings, w.field) ||
      typeof w.presentation !== 'string' ||
      !['number', 'bar', 'gauge', 'trend'].includes(w.presentation)
    )
      return false;
    const domain = dashboardDomain(w.field as DashboardReading);
    if (['bar', 'gauge'].includes(w.presentation) && !domain) return false;
    if ('range' in w) {
      const r = w.range;
      if (
        !domain ||
        !object(r) ||
        !keys(r, ['min', 'max']) ||
        typeof r.min !== 'number' ||
        typeof r.max !== 'number' ||
        !Number.isFinite(r.min) ||
        !Number.isFinite(r.max) ||
        r.min >= r.max ||
        r.min < domain.bounds.min ||
        r.max > domain.bounds.max
      )
        return false;
    }
    return true;
  });
}
