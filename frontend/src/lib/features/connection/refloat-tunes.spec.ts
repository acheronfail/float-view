import { describe, expect, it, vi } from 'vitest';
import type { RefloatConfigurationValues, RefloatTune } from '$lib/backend/contract';
import { observedTunes, tuneLabel } from './refloat-tunes';

const current: RefloatConfigurationValues = {
  identity: {
    packageName: 'refloat',
    packageVersion: '1.2.3',
    schemaFingerprint: 'a'.repeat(64),
    wireSignature: 123,
  },
  revision: 7,
  source: 'current',
  values: {
    gain: { type: 'double', value: 1.25 },
    'hardware.current_max': { type: 'double', value: 100 },
  },
};

describe('Current Tune', () => {
  const tune: RefloatTune = {
    tuneId: 'street',
    revision: 1,
    name: 'Street',
    description: null,
    identity: current.identity,
    values: { gain: current.values.gain! },
    createdAt: '',
    updatedAt: '',
  };
  it('collects matches across pages from the same observation', async () => {
    const result = await observedTunes(
      async (cursor) =>
        cursor
          ? { items: [tune], nextCursor: null, observation: { id: 'a', matchingIds: ['street'] } }
          : { items: [{ ...tune, tuneId: 'trail' }], nextCursor: 'next', observation: { id: 'a', matchingIds: [] } },
      () => false
    );
    expect(result?.observationId).toBe('a');
    expect(result?.items.length).toBe(2);
    expect(tuneLabel(result!.items.filter((t) => result!.matches.has(t.tuneId)))).toBe('Street');
    expect(tuneLabel([])).toBe('Custom');
    expect(tuneLabel(null)).toBe('Unknown');
  });
  it('rejects incomplete, mixed and cancelled observations and bounds paging', async () => {
    const page = { items: [tune], nextCursor: 'next', observation: { id: 'a', matchingIds: [] } };
    expect(
      await observedTunes(
        async (cursor) => (cursor ? { ...page, nextCursor: null, observation: { id: 'b', matchingIds: [] } } : page),
        () => false
      )
    ).toBeNull();
    expect(
      await observedTunes(
        async () => null,
        () => false
      )
    ).toBeNull();
    const list = vi.fn(async () => ({ ...page, items: [] }));
    expect(await observedTunes(list, () => true)).toBeNull();
    expect(list).toHaveBeenCalledTimes(1);
    list.mockClear();
    expect(await observedTunes(list, () => false)).toBeNull();
    expect(list).toHaveBeenCalledTimes(20);
  });
});
