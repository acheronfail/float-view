import { git, isCandidateVersion, isNightlyVersion, latestRelease, latestStable, parseVersion } from './version.ts';

export function releaseNotesBase(tag: string, commit: string, cwd = process.cwd()): string {
  parseVersion(tag);
  if (isNightlyVersion(tag)) return latestRelease(commit, cwd);
  if (isCandidateVersion(tag)) return latestRelease(commit, cwd, tag);
  return latestStable(commit, cwd, tag);
}

const areas = [
  ['app', 'App'],
  ['apple', 'Apple'],
  ['android', 'Android'],
  ['windows', 'Windows'],
  ['linux', 'Linux'],
  ['other', 'Other changes'],
] as const;

function escapeMarkdown(value: string): string {
  return value.replace(/[\\`*_{}\[\]<>]/g, '\\$&');
}

export function releaseNotes(
  tag: string,
  commit: string,
  previousTag: string,
  repository: string,
  cwd = process.cwd()
): string {
  const url = `https://github.com/${repository}`;
  const range = `${previousTag}..${commit}`;
  // Include direct and branch commits, without duplicating merge commit titles.
  const log = git(['log', '--reverse', '--no-merges', '--format=%H%x09%s', range, '--'], cwd);
  const groups = new Map<string, string[]>();
  for (const line of log ? log.split('\n') : []) {
    const separator = line.indexOf('\t');
    const sha = line.slice(0, separator);
    const title = line.slice(separator + 1);
    if (title.startsWith('repo:')) continue;
    const match = /^([a-z]+): (.+)$/.exec(title);
    const area = areas.some(([prefix]) => prefix !== 'other' && prefix === match?.[1]) ? match![1]! : 'other';
    const entries = groups.get(area) ?? [];
    entries.push(
      `- ${escapeMarkdown(area === 'other' ? title : match![2]!)} ([${sha.slice(0, 7)}](${url}/commit/${sha}))`
    );
    groups.set(area, entries);
  }
  const sections = areas.flatMap(([area, heading]) => {
    const entries = groups.get(area);
    return entries ? [`## ${heading}\n\n${entries.join('\n')}`] : [];
  });
  if (!sections.length) sections.push('No changes since the previous release.');
  const changelog = `${url}/compare/${encodeURIComponent(previousTag)}...${encodeURIComponent(tag)}`;
  return `${sections.join('\n\n')}\n\n**Full Changelog**: ${changelog}`;
}
