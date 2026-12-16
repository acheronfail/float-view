import { describe, expect, it } from 'vitest';
import { tuneCompatibilityVersion } from './refloat-tune-version';

describe('Tune version labels', () => {
  it.each([
    ['1.0.0', '1.0.x'],
    ['1.1.255', '1.1.x'],
    ['1.2.3', '1.2.x'],
    ['1.3.1', '1.3.x'],
    ['1.3.1-beta2', '1.3.x'],
    ['1.3.1-beta3', '1.3.x'],
  ])('displays %s as %s', (version, label) => {
    expect(tuneCompatibilityVersion(version)).toBe(label);
  });

  it.each(['1.3.1-beta1', '1.3.1-beta4', '1.4.0', '1.3.256', '1.3.01'])('keeps %s exact', (version) => {
    expect(tuneCompatibilityVersion(version)).toBe(version);
  });
});
