import type { AnnouncementEntry } from '$lib/backend/contract';
import type { IconName } from '$lib/ui/icon';

export const alertIcons = {
  speed: 'gauge',
  load: 'zap',
  footpad: 'footprints',
  battery: 'battery',
  temperature: 'thermometer',
} satisfies Record<AnnouncementEntry['kind'], IconName>;

// Newest first. Keep the oldest ID as the key so another repeat doesn't
// replace the focused disclosure button.
export function groupAlerts(entries: AnnouncementEntry[]) {
  const groups: { key: number; latest: AnnouncementEntry; earlier: AnnouncementEntry[] }[] = [];
  for (const entry of entries) {
    const group = groups.at(-1);
    if (
      group &&
      entry.kind === group.latest.kind &&
      entry.parts.length === group.latest.parts.length &&
      entry.parts.every((part, i) => part === group.latest.parts[i])
    ) {
      group.earlier.push(entry);
      group.key = entry.id;
    } else {
      groups.push({ key: entry.id, latest: entry, earlier: [] });
    }
  }
  return groups;
}

export function alertPreview(entries: AnnouncementEntry[] | null, failed: boolean, now: number) {
  if (failed) return { detail: 'Couldn’t load the latest alert' };
  if (!entries) return { detail: 'Loading alerts…' };
  const latest = entries[0];
  if (!latest) return { detail: 'No alerts this ride' };
  const minutes = Math.floor((now - Date.parse(latest.firedAt)) / 60_000);
  const age = minutes >= 60 ? `${Math.floor(minutes / 60)} hr ago` : minutes >= 1 ? `${minutes} min ago` : 'just now';
  const message = (latest.kind === 'speed' ? 'Speed ' : '') + latest.parts.join(' · ');
  const count = entries.length;
  return {
    detail: `${message} · ${age}`,
    badge: { text: String(count), label: count === 1 ? '1 alert' : `${count} alerts` },
  };
}
