import { defaultUnitPreferences } from '$lib/backend/contract';
import { displayMeasurement } from '$lib/features/measurements/format';
import type { SessionSeriesColumn } from '$lib/backend/session-data';
import type { SessionChartGroup } from './session-fields';
import type { Viewport } from './viewport';
import { finiteDomain } from './history-geometry';

export const Y_TICK_COUNT = 5;

/** Hidden lines and excluded time must not influence automatic axis bounds. */
export function chartDomain(
  group: SessionChartGroup,
  columns: Readonly<Record<string, SessionSeriesColumn>> | null | undefined,
  hidden: ReadonlySet<string>,
  viewport: Viewport,
  intervals?: readonly Viewport[],
  units = defaultUnitPreferences
) {
  if (group.fields.every((field) => hidden.has(field.name))) return null;
  const extrema = chartExtrema(group, columns, hidden, viewport, intervals);
  return chartDomainFromExtrema(group, extrema, units);
}

export function chartDomainFromExtrema(
  group: SessionChartGroup,
  extrema: { min: number; max: number } | null,
  units = defaultUnitPreferences
) {
  const domain = finiteDomain(extrema ? [extrema.min, extrema.max] : [], group.axis);
  if (!domain || group.axis.kind === 'fixed') return domain;

  // Keep adjacent tick labels distinct without magnifying floating-point
  // noise into a full-height excursion on nearly constant traces.
  const unit = group.unit ?? '';
  const scale =
    group.format === 'percent' ? 100 : displayMeasurement(1, unit, units) - displayMeasurement(0, unit, units);
  // Two display increments per interval keep the scale symmetric around
  // zero even when the middle reading is a tiny negative residual.
  const minSpan = ((Y_TICK_COUNT - 1) * 2 * 10 ** -group.precision) / scale;
  if (domain.max - domain.min >= minSpan) return domain;
  const center = (domain.min + domain.max) / 2;
  return { min: center - minSpan / 2, max: center + minSpan / 2 };
}

export function chartShowsMinimum(group: SessionChartGroup): boolean {
  return !['load', 'speedKph', 'erpm', 'distanceM', 'odometerM', 'charge', 'energy'].includes(group.id);
}

/** Reduced series retain bucket extrema; never use padded axis bounds as readings. */
export function chartExtrema(
  group: SessionChartGroup,
  columns: Readonly<Record<string, SessionSeriesColumn>> | null | undefined,
  hidden: ReadonlySet<string>,
  viewport: Viewport,
  intervals?: readonly Viewport[]
): { min: number; max: number } | null {
  const { startElapsedMs, endElapsedMs } = viewport;
  let min = Infinity;
  let max = -Infinity;
  for (const field of group.fields) {
    if (hidden.has(field.name)) continue;
    const column = columns?.[field.name];
    column?.values.forEach((value, index) => {
      const elapsed = column.elapsedMs[index];
      if (value == null || !Number.isFinite(value) || elapsed == null) return;
      if (elapsed < startElapsedMs || elapsed > endElapsedMs) return;
      if (intervals && !intervals.some((range) => elapsed >= range.startElapsedMs && elapsed <= range.endElapsedMs))
        return;
      min = Math.min(min, value);
      max = Math.max(max, value);
    });
  }
  return min === Infinity ? null : { min, max };
}
