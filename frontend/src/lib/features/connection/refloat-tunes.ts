import type { ActiveConnection, RefloatTuneSummary, RefloatTuneListPage } from '$lib/backend/contract';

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
    if (!cursor) return { items, matches, observationId };
  }
  return null;
}

export function tuneLabel(matches: RefloatTuneSummary[] | null) {
  if (!matches) return 'Unknown';
  if (matches.length > 1) return `${matches.length} matches`;
  return matches[0]?.name ?? 'Custom';
}
