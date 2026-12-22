import type { BackendMethod } from './contract.ts';

export function requestTimeoutMs(method: BackendMethod, fallback = 5_000): number {
  // Verified writes can use the full seven-second service deadline before the reply reaches us.
  return method === 'refloat.tune.apply' || method === 'refloat.configuration.write'
    ? Math.max(8_000, fallback)
    : fallback;
}
