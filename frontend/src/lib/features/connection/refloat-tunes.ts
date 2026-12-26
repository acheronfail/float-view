import { sameRefloatIdentity } from './refloat-configuration.svelte';
import type {
  ActiveConnection,
  RefloatConfigurationIdentity,
  RefloatConfigurationValue,
  RefloatConfigurationValues,
  RefloatTune,
  RefloatTuneSummary,
  RefloatTuneListPage,
} from '$lib/backend/contract';

export interface RefloatTuneCaptureBackend {
  readRefloatConfiguration(
    source: 'current' | 'default',
    refresh?: boolean
  ): Promise<RefloatConfigurationValues | null>;
  createRefloatTune(
    name: string,
    description: string | null,
    identity: RefloatConfigurationIdentity,
    sourceRevision: number,
    values: Record<string, RefloatConfigurationValue>
  ): Promise<RefloatTune | null>;
}

export async function captureCurrentRefloatTune(
  backend: RefloatTuneCaptureBackend,
  name: string,
  description: string | null,
  tuneFieldNames: readonly string[]
): Promise<{ current: RefloatConfigurationValues; tune: RefloatTune } | null> {
  const captured = await readCurrentTune(backend, tuneFieldNames);
  if (!captured) return null;
  const { current, values } = captured;
  const tune = await backend.createRefloatTune(name, description, current.identity, current.revision, values);
  return tune ? { current, tune } : null;
}

export interface RefloatTuneOverwriteBackend extends Pick<RefloatTuneCaptureBackend, 'readRefloatConfiguration'> {
  updateRefloatTune(
    tuneId: string,
    expectedRevision: number,
    name: string,
    description: string | null,
    values: Record<string, RefloatConfigurationValue>
  ): Promise<RefloatTune | null>;
}

export async function overwriteCurrentRefloatTune(
  backend: RefloatTuneOverwriteBackend,
  existing: RefloatTune,
  tuneFieldNames: readonly string[],
  reviewedIdentity = existing.identity
): Promise<{ current: RefloatConfigurationValues; tune: RefloatTune } | null> {
  const captured = await readCurrentTune(backend, tuneFieldNames);
  if (!captured) return null;
  if (!sameRefloatIdentity(reviewedIdentity, captured.current.identity))
    throw new Error('This tune uses a different Refloat version or configuration.');
  const tune = await backend.updateRefloatTune(
    existing.tuneId,
    existing.revision,
    existing.name,
    existing.description,
    captured.values
  );
  return tune ? { current: captured.current, tune } : null;
}

async function readCurrentTune(
  backend: Pick<RefloatTuneCaptureBackend, 'readRefloatConfiguration'>,
  tuneFieldNames: readonly string[]
) {
  const current = await backend.readRefloatConfiguration('current', true);
  if (!current) return null;
  const values = Object.fromEntries(
    tuneFieldNames.flatMap((fieldName) => {
      const value = current.values[fieldName];
      return value ? [[fieldName, value] as const] : [];
    })
  );
  if (Object.keys(values).length !== tuneFieldNames.length || !tuneFieldNames.length) {
    throw new Error('The complete Tune fields are unavailable. Close this dialog and retry loading Tunes.');
  }
  return { current, values };
}

// Stable across telemetry updates. A different route, schema or lost read invalidates the lookup.
export function tuneObservationTarget(connection: ActiveConnection | null | undefined) {
  const config = connection?.refloatConfiguration;
  if (
    connection?.state !== 'ready' ||
    !config?.currentLoaded ||
    config.pendingOperation ||
    (config.availability !== 'deferred' && config.availability !== 'ready')
  )
    return null;
  return JSON.stringify([
    connection.deviceId,
    connection.controllerConnection,
    config.availability,
    config.packageVersion,
    config.schemaFingerprint,
    config.wireSignature,
  ]);
}

export async function observedTunes(
  list: (cursor: string | null) => Promise<RefloatTuneListPage | null>,
  cancelled: () => boolean
) {
  const items: RefloatTuneSummary[] = [];
  const matches = new Set<string>();
  const seen = new Set<string>();
  let cursor: string | null = null;
  let observationId: string | undefined;
  for (let page = 0; page < 20; page++) {
    const result = await list(cursor);
    if (!result?.observation || cancelled()) return null;
    const { id, matchingIds } = result.observation;
    if (!id || (observationId && id !== observationId)) return null;
    observationId = id;
    for (const item of result.items) {
      if (seen.has(item.tuneId)) return null;
      seen.add(item.tuneId);
      items.push(item);
    }
    for (const match of matchingIds) matches.add(match);
    cursor = result.nextCursor;
    if (!cursor) return { items, matches };
  }
  return null;
}

export function tuneLabel(matches: RefloatTuneSummary[] | null) {
  if (!matches) return 'Unknown';
  if (matches.length > 1) return `${matches.length} matches`;
  return matches[0]?.name ?? 'Custom';
}
