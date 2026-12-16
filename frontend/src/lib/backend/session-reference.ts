import {
  type SessionDataRange,
  type SessionGapPolicy,
  type SessionSeriesColumn,
  type SessionSeriesRequest,
} from './session-data.ts';
import {
  MAX_SESSION_CURSOR_BYTES,
  MAX_SESSION_EVENT_ROWS,
  MAX_SESSION_SAMPLE_ROWS,
  MAX_SESSION_SERIES_BUCKETS,
  MAX_SESSION_SERIES_OBSERVATIONS,
  type SessionPublishedSnapshot,
} from './contract.ts';

export interface ReferenceSample {
  sequence: number;
  elapsedMs: number;
  rideState?: string;
  resetFields?: string[];
  values: Record<string, number | null>;
}

export interface ReferenceEvent {
  sequence: number;
  sourceSampleSequence: number;
  elapsedMs: number;
  kind: string;
  value: string;
}

export interface ReferenceReducerOptions {
  expectedPersistenceMs?: number;
  ridingPersistenceMs?: number;
  retainedResolutionSeconds?: number;
}

function automaticGap(previous: ReferenceSample, next: ReferenceSample, options: ReferenceReducerOptions): boolean {
  const idle = options.expectedPersistenceMs ?? 1_000;
  const interval = previous.rideState === 'riding' ? (options.ridingPersistenceMs ?? idle) : idle;
  return (
    next.elapsedMs - previous.elapsedMs >
    Math.max(1_000, 3 * interval, (options.retainedResolutionSeconds ?? 0) * 3_000)
  );
}

export function reduceSeries(
  input: readonly ReferenceSample[],
  fields: readonly string[],
  range: SessionDataRange,
  buckets: number,
  gapPolicy: SessionGapPolicy,
  options: ReferenceReducerOptions = {}
): Record<string, SessionSeriesColumn> {
  if (
    buckets < 1 ||
    !Number.isSafeInteger(buckets) ||
    buckets > MAX_SESSION_SERIES_BUCKETS ||
    fields.length < 1 ||
    fields.length > 16 ||
    new Set(fields).size !== fields.length
  )
    throw new RangeError('Invalid series bounds');
  const rows = input
    .filter((row) => row.elapsedMs >= range.startElapsedMs && row.elapsedMs <= range.endElapsedMs)
    .slice()
    .sort((left, right) => left.elapsedMs - right.elapsedMs || left.sequence - right.sequence);
  const span = BigInt(range.endElapsedMs - range.startElapsedMs) + 1n;
  const thresholdMs = gapPolicy.thresholdSeconds === null ? null : Math.round(gapPolicy.thresholdSeconds * 1_000);
  const generations = new Map<string, number>();
  const selected = new Map<string, Map<number, { row: ReferenceSample; value: number; generation: number }>>();
  const byBucket = new Map<
    string,
    Map<number, Map<number, { row: ReferenceSample; value: number; generation: number }>>
  >();
  for (const field of fields) {
    selected.set(field, new Map());
    byBucket.set(field, new Map());
  }
  let previous: ReferenceSample | undefined;
  for (const row of rows) {
    const hasTimeGap =
      previous &&
      (thresholdMs === null ? automaticGap(previous, row, options) : row.elapsedMs - previous.elapsedMs > thresholdMs);
    if (hasTimeGap) fields.forEach((field) => generations.set(field, (generations.get(field) ?? 0) + 1));
    previous = row;
    for (const field of fields) {
      const value = row.values[field] ?? null;
      if (row.resetFields?.includes(field)) generations.set(field, (generations.get(field) ?? 0) + 1);
      if (value === null) {
        generations.set(field, (generations.get(field) ?? 0) + 1);
        continue;
      }
      const generation = generations.get(field) ?? 0;
      const bucket = bucketIndex(row.elapsedMs, range, buckets, span);
      const bucketMap = byBucket.get(field)!;
      const currentBucket = bucketMap.get(bucket) ?? new Map();
      const selectedField = selected.get(field)!;
      for (const sequence of currentBucket.keys()) selectedField.delete(sequence);
      currentBucket.set(row.sequence, { row, value, generation });
      bucketMap.set(bucket, currentBucket);
      const current = [...currentBucket.values()];
      const first = current.reduce((a, b) => (compareKey(a.row, b.row) <= 0 ? a : b));
      const last = current.reduce((a, b) => (compareKey(a.row, b.row) >= 0 ? a : b));
      const minimum = current.reduce((a, b) => (b.value < a.value ? b : a));
      const maximum = current.reduce((a, b) => (b.value > a.value ? b : a));
      const roles = [first, minimum, maximum, last];
      const unique = new Map(roles.map((candidate) => [candidate.row.sequence, candidate]));
      currentBucket.clear();
      for (const candidate of unique.values()) currentBucket.set(candidate.row.sequence, candidate);
      for (const candidate of currentBucket.values()) selectedField.set(candidate.row.sequence, candidate);
    }
  }
  const result: Record<string, SessionSeriesColumn> = {};
  for (const field of fields) {
    const rowsBySequence = [...selected.get(field)!.values()].sort((left, right) => compareKey(left.row, right.row));
    result[field] = {
      elapsedMs: rowsBySequence.map((item) => item.row.elapsedMs),
      sequence: rowsBySequence.map((item) => item.row.sequence),
      values: rowsBySequence.map((item) => item.value),
      generations: rowsBySequence.map((item) => item.generation),
    };
  }
  if (Object.values(result).reduce((sum, column) => sum + column.values.length, 0) > MAX_SESSION_SERIES_OBSERVATIONS)
    throw new RangeError('Series observation bound exceeded');
  return result;
}

/** Software fixture for the cumulative series mode. */
export function reduceEnergy(
  input: readonly ReferenceSample[],
  request: SessionSeriesRequest,
  options: ReferenceReducerOptions = {}
) {
  const fields = request.fields;
  const names = fields.length === 2 ? [...fields, 'netEnergyWh'] : fields;
  const previous = new Map<string, number>(),
    totals = new Map<string, number>();
  const rows: ReferenceSample[] = [];
  for (const row of input) {
    if (row.sequence > request.snapshot.committedSampleSequence || row.elapsedMs > request.range.endElapsedMs) continue;
    const valid = (v: number | null | undefined): v is number => v != null && Number.isFinite(v) && v >= 0;
    if (!previous.size && !fields.every((f) => valid(row.values[f]))) continue;
    const values: Record<string, number | null> = {},
      resetFields: string[] = [];
    for (const field of fields) {
      const v = row.values[field];
      if (!valid(v)) {
        values[field] = null;
        continue;
      }
      const delta = v - (previous.get(field) ?? v);
      if (delta < 0) resetFields.push(field);
      previous.set(field, v);
      values[field] = (totals.get(field) ?? 0) + Math.max(0, delta);
      totals.set(field, values[field]);
    }
    if (fields.length === 2) {
      const { wattHoursDrawnWh: a, wattHoursChargedWh: b } = values;
      values.netEnergyWh = a != null && b != null ? a - b : null;
      if (resetFields.length) resetFields.push('netEnergyWh');
    }
    rows.push({ ...row, values, resetFields });
  }
  const columns: Record<string, SessionSeriesColumn> = {};
  const energyResets: { elapsedMs: number; sequence: number }[] = [];
  for (const [startElapsedMs, endElapsedMs, buckets] of request.energyIntervals!) {
    const range = { startElapsedMs, endElapsedMs };
    const reduced = reduceSeries(rows, names, range, buckets, request.gapPolicy, options);
    let last = -1;
    for (const { elapsedMs, sequence, resetFields } of rows) {
      if (!resetFields?.length || elapsedMs < startElapsedMs || elapsedMs > endElapsedMs) continue;
      const bucket = bucketIndex(elapsedMs, range, buckets, BigInt(endElapsedMs - startElapsedMs) + 1n);
      if (bucket !== last) energyResets.push({ elapsedMs, sequence });
      last = bucket;
    }
    for (const [field, col] of Object.entries(reduced)) {
      const out: SessionSeriesColumn = (columns[field] ??= {
        values: [],
        generations: [],
        elapsedMs: [],
        sequence: [],
      });
      const offset = (out.generations.at(-1) ?? -1) + 1;
      out.values.push(...col.values);
      out.generations.push(...col.generations.map((g) => g + offset));
      out.elapsedMs.push(...col.elapsedMs);
      out.sequence.push(...col.sequence);
    }
  }
  return { columns, energyResets, fields: names.map((name) => ({ name, source: 'stable' as const })) };
}

export interface CursorState {
  version: 1;
  sessionId: string;
  snapshot: SessionPublishedSnapshot;
  range: SessionDataRange;
  elapsedMs: number;
  sequence: number;
}

export function encodeCursor(value: Omit<CursorState, 'version'>): string {
  const encoded = toBase64Url(JSON.stringify({ version: 1, ...value }));
  if (new TextEncoder().encode(encoded).byteLength > MAX_SESSION_CURSOR_BYTES)
    throw new RangeError('Cursor exceeds its bound');
  return encoded;
}

export function decodeCursor(value: string): CursorState {
  if (new TextEncoder().encode(value).byteLength > MAX_SESSION_CURSOR_BYTES)
    throw new RangeError('Cursor exceeds its bound');
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(value));
  } catch {
    throw new RangeError('Invalid cursor');
  }
  if (!parsed || typeof parsed !== 'object' || (parsed as CursorState).version !== 1)
    throw new RangeError('Invalid cursor');
  const cursor = parsed as CursorState;
  if (
    !Number.isSafeInteger(cursor.elapsedMs) ||
    !Number.isSafeInteger(cursor.sequence) ||
    typeof cursor.sessionId !== 'string'
  )
    throw new RangeError('Invalid cursor');
  return cursor;
}

export function paginateSamples(
  rows: readonly ReferenceSample[],
  limit: number,
  cursor: CursorState | null,
  options: ReferenceReducerOptions = {}
) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_SESSION_SAMPLE_ROWS)
    throw new RangeError('Invalid sample page size');
  const sorted = rows.slice().sort(compareKey);
  const start = cursor ? sorted.findIndex((row) => compareKey(row, cursor) > 0) : 0;
  const offset = start < 0 ? sorted.length : start;
  const page = sorted.slice(offset, offset + limit);
  const last = page.at(-1);
  return {
    rows: page,
    automaticGapAfter: page.map((row, i) => {
      const next = sorted[offset + i + 1];
      return next ? automaticGap(row, next, options) : false;
    }),
    nextKey:
      last && offset + page.length < sorted.length ? { elapsedMs: last.elapsedMs, sequence: last.sequence } : null,
  };
}

export function paginateEvents(
  rows: readonly ReferenceEvent[],
  limit: number,
  cursor: CursorState | null
): { rows: ReferenceEvent[]; nextCursor: CursorState | null } {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_SESSION_EVENT_ROWS)
    throw new RangeError('Invalid event page size');
  const sorted = rows.slice().sort((left, right) => left.elapsedMs - right.elapsedMs || left.sequence - right.sequence);
  const offset = cursor
    ? Math.max(
        0,
        sorted.findIndex(
          (row) =>
            row.elapsedMs > cursor.elapsedMs || (row.elapsedMs === cursor.elapsedMs && row.sequence > cursor.sequence)
        )
      )
    : 0;
  const page = sorted.slice(offset, offset + limit);
  const last = page.at(-1);
  return {
    rows: page,
    nextCursor:
      last && offset + page.length < sorted.length && cursor
        ? { ...cursor, elapsedMs: last.elapsedMs, sequence: last.sequence }
        : null,
  };
}

function compareKey(
  left: { elapsedMs: number; sequence: number },
  right: { elapsedMs: number; sequence: number }
): number {
  return left.elapsedMs - right.elapsedMs || left.sequence - right.sequence;
}

function bucketIndex(elapsedMs: number, range: SessionDataRange, buckets: number, span: bigint): number {
  const offset = BigInt(elapsedMs - range.startElapsedMs);
  return Math.min(buckets - 1, Number((offset * BigInt(buckets)) / span));
}

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
}
