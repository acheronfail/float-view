import { describe, expect, it } from 'vitest';
import type { AnnouncementEntry } from '$lib/backend/contract';
import { alertPreview, groupAlerts } from './alert-log';

function reading(id: number, speed = 32): AnnouncementEntry {
  return { id, kind: 'load', parts: ['Duty cycle 78%', `${speed} km/h`], firedAt: new Date(id * 1000).toISOString() };
}

describe('ride alert log', () => {
  it('groups only consecutive alerts with matching kind and all readings', () => {
    const groups = groupAlerts([
      reading(7),
      reading(6),
      reading(5, 33),
      reading(4),
      { ...reading(3), kind: 'footpad' },
      { ...reading(2), parts: ['Duty cycle 78%'] },
      reading(1),
    ]);
    expect(groups.map((g) => g.latest.id)).toEqual([7, 5, 4, 3, 2, 1]);
    expect(groups[0].earlier).toEqual([reading(6)]);
  });
  it('preserves each timestamp and the disclosure key when a repeat arrives', () => {
    const initial = [reading(2), reading(1)];
    const [group] = groupAlerts([reading(3), ...initial]);
    expect(group.key).toBe(groupAlerts(initial)[0].key);
    expect(group.earlier).toEqual(initial);
    expect(group.latest).toEqual(reading(3));
  });
});

describe('alert preview', () => {
  it('distinguishes missing, empty and unavailable history', () => {
    expect(alertPreview(null, false, 0).detail).toBe('Loading alerts…');
    expect(alertPreview([], false, 0)).toEqual({ detail: 'No alerts this ride' });
    expect(alertPreview([reading(1)], true, 0).detail).toContain('Couldn’t load');
  });
  it('shows the latest combined readings and counts every repeat', () => {
    expect(alertPreview([reading(2), reading(1)], false, 122000)).toEqual({
      detail: 'Duty cycle 78% · 32 km/h · 2 min ago',
      badge: { text: '2', label: '2 alerts' },
    });
  });
  it('labels speed, handles clock skew and ages with the ride', () => {
    const entries: AnnouncementEntry[] = [{ ...reading(1), kind: 'speed', parts: ['22 mph'] }];
    expect(alertPreview(entries, false, 0)).toEqual({
      detail: 'Speed 22 mph · just now',
      badge: { text: '1', label: '1 alert' },
    });
    expect(alertPreview(entries, false, 3601000).detail).toBe('Speed 22 mph · 1 hr ago');
  });
});
