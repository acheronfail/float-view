import { expect, it } from 'vitest';
import { validateSessionDataRequest, validateSessionDataResult } from './session-data';

const request = {
  kind: 'tuneHistory' as const,
  sessionId: 'ride',
  limit: 3,
  range: { startElapsedMs: 0, endElapsedMs: 500 },
  snapshot: {
    historyRevision: 0,
    committedSampleSequence: 0,
    committedEventSequence: 4,
    committedElapsedMs: 500,
    committedLocationSequence: 0,
    committedLocationElapsedMs: 0,
  },
};
const field = { name: 'kp', label: 'Gain', value: 3.5, scale: 1, precision: 2, suffix: '', choice: null };
const first = { sequence: 1, elapsedMs: 0, settings: [field] };

it('requires bounded pages and ordered, complete observations within the published ride', () => {
  expect(validateSessionDataRequest(request)).toEqual(request);
  expect(() => validateSessionDataRequest({ ...request, limit: 4 })).toThrow();
  expect(() => validateSessionDataRequest({ ...request, fields: ['speedKph'] })).toThrow();
  const page = { ...request, tunes: [first, { ...first, sequence: 4, elapsedMs: 500 }], nextCursor: null };
  expect(validateSessionDataResult(page, request)).toEqual(page);
  for (const invalid of [
    first,
    { ...first, sequence: 5 },
    { ...first, sequence: 2, elapsedMs: 501 },
    { ...first, sequence: 2, settings: [field, field] },
    { ...first, sequence: 2, settings: [{ ...field, scale: 0 }] },
    { ...first, sequence: 2, settings: [{ ...field, value: {} }] },
  ])
    expect(() => validateSessionDataResult({ ...page, tunes: [first, invalid] }, request)).toThrow();
});
