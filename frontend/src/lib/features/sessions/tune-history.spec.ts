import { expect, it } from 'vitest';
import type { RecordedSetting, RecordedTune } from '$lib/backend/contract';
import { tuneDifferences } from './tune-history';
const gain: RecordedSetting = {
  name: 'kp',
  label: 'Gain',
  value: 0.25,
  scale: 100,
  precision: 0,
  suffix: '%',
  choice: null,
};
const enabled = { ...gain, name: 'enable', label: 'Enabled', value: true };
const first: RecordedTune = { sequence: 1, elapsedMs: 100, settings: [gain, enabled] };
it('shows the first tune and only changes by name in later observations', () => {
  expect(tuneDifferences(first).map((v) => v.after)).toEqual(['25 %', 'On']);
  expect(tuneDifferences({ ...first, settings: [enabled, { ...gain, value: 0.5 }] }, first)).toEqual([
    { name: 'kp', label: 'Gain', before: '25 %', after: '50 %' },
  ]);
});
it('retains missing fields, enum choices and differences below editor precision', () => {
  const next = {
    ...first,
    settings: [
      { ...gain, value: 0.251 },
      { ...enabled, name: 'mode', value: 1, choice: 'Smooth' },
    ],
  };
  expect(tuneDifferences(next, first).map((v) => [v.before, v.after])).toEqual([
    ['25 %', '25.1 %'],
    ['Not recorded', 'Smooth'],
    ['On', 'Not recorded'],
  ]);
});
