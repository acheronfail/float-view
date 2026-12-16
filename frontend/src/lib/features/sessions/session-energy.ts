import { ENERGY_COUNTERS, type SessionMetadata } from '$lib/backend/contract';
import type { SessionReviewController } from '$lib/backend/session-controller';
import type { SessionSeriesResult } from '$lib/backend/session-data';
import { intervalBuckets, MAX_MAP_INTERVALS } from './map-filter';
import type { Viewport } from './viewport';

export async function loadSessionEnergy(
  controller: SessionReviewController,
  metadata: SessionMetadata,
  intervals: readonly Viewport[],
  width: number,
  thresholdSeconds: number | null
): Promise<SessionSeriesResult> {
  if (metadata.storedSampleCount > 1_000_000) throw new Error('This session is too large to display session energy.');
  if (!intervals.length || intervals.length > MAX_MAP_INTERVALS) throw new Error('Invalid energy chart intervals.');
  const fields = ENERGY_COUNTERS.filter((name) => metadata.fields.some((field) => field.name === name));
  const buckets = intervalBuckets(intervals, width);
  return controller.loadEnergy(
    fields,
    intervals.map(({ startElapsedMs, endElapsedMs }, i) => [startElapsedMs, endElapsedMs, buckets[i]!]),
    thresholdSeconds
  );
}
