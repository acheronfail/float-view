import type { SessionLocationPoint, UnitPreference } from '$lib/backend/contract';
import { milesPerKilometre } from '../measurements/format';

export function efficiency(netWh: number | null, distanceM: number | null | undefined, units: UnitPreference) {
  if (netWh == null || distanceM == null || distanceM <= 0) return '—';
  const imperial = units === 'imperial';
  const distance = (distanceM / 1000) * (imperial ? milesPerKilometre : 1);
  const value = netWh / distance;
  return Number.isFinite(value) ? `${value.toFixed(1)} Wh/${imperial ? 'mi' : 'km'}` : '—';
}

// Require three metres of sustained change before counting a climb or reversal.
// Retain the turning point so a long gradual slope counts in full.
export function elevationChange(track: readonly (readonly Pick<SessionLocationPoint, 'altitudeM'>[])[] | null) {
  let gain = 0,
    loss = 0,
    measured = false;
  for (const segment of track ?? []) {
    let low: number | null = null,
      high: number | null = null;
    let direction = 0;
    for (const { altitudeM: h } of segment) {
      if (h === null) {
        low = high = null;
        direction = 0;
        continue;
      }
      if (low === null || high === null) {
        low = high = h;
        continue;
      }
      measured = true;
      if (direction >= 0 && h > high) {
        if (direction > 0 || h - low >= 3) {
          gain += h - (direction > 0 ? high : low);
          direction = 1;
          low = h;
        }
        high = h;
      } else if (direction <= 0 && h < low) {
        if (direction < 0 || high - h >= 3) {
          loss += (direction < 0 ? low : high) - h;
          direction = -1;
          high = h;
        }
        low = h;
      } else if (direction > 0 && high - h >= 3) {
        loss += high - h;
        direction = -1;
        low = high = h;
      } else if (direction < 0 && h - low >= 3) {
        gain += h - low;
        direction = 1;
        low = high = h;
      }
    }
  }
  return measured ? { gain, loss } : null;
}

const localTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
export function timeRange(startedAt: string, endedAt?: string | null) {
  const start = new Date(startedAt);
  if (!Number.isFinite(start.getTime())) return '';
  const end = endedAt ? new Date(endedAt) : null;
  if (!end || !Number.isFinite(end.getTime())) return localTime.format(start);
  return localTime.formatRange(start, end);
}
