import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { releaseNotes, releaseNotesBase } from './notes.ts';
import { git } from './version.ts';

const directories: string[] = [];
afterEach(() => {
  for (const cwd of directories.splice(0)) rmSync(cwd, { recursive: true, force: true });
});

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'float-notes-'));
  directories.push(cwd);
  git(['init', '-b', 'master', cwd]);
  git(['config', 'user.email', 'test@example.invalid'], cwd);
  git(['config', 'user.name', 'Test'], cwd);
  function commit(title: string) {
    git(['-c', 'core.hooksPath=/dev/null', 'commit', '--allow-empty', '-m', title], cwd);
    return git(['rev-parse', 'HEAD'], cwd);
  }
  commit('app: Previous release');
  git(['tag', '-a', 'v0.1.0', '-m', 'Base release'], cwd);
  return {
    cwd,
    commit,
    notes: () => releaseNotes('v0.2.0', 'HEAD', 'v0.1.0', 'test/repo', cwd),
  };
}

test('direct commits are grouped by area with commit links and a stable comparison', () => {
  const f = fixture();
  f.commit('repo: Fix release counter');
  const app = f.commit('app: Show speed');
  f.commit('apple: Improve iOS voices');
  f.commit('android: Fix permissions');
  f.commit('windows: Support Windows Bluetooth');
  f.commit('linux: Integrate Linux permissions');
  f.commit('app: Record rides');
  const notes = f.notes();
  for (const heading of ['App', 'Apple', 'Android', 'Windows', 'Linux'])
    assert.ok(notes.includes(`## ${heading}\n`));
  assert.match(notes, /## Windows\n\n- Support Windows Bluetooth/);
  assert.match(notes, /## Linux\n\n- Integrate Linux permissions/);
  assert.ok(notes.includes(`- Show speed ([${app.slice(0, 7)}](https://github.com/test/repo/commit/${app}))`));
  assert.ok(notes.indexOf('Show speed') < notes.indexOf('Record rides'));
  assert.ok(notes.includes('https://github.com/test/repo/compare/v0.1.0...v0.2.0'));
  assert.doesNotMatch(notes, /Previous release|app:|## Other changes|Repository|Fix release counter/);
});

test('repository-only changes are excluded from release notes', () => {
  const f = fixture();
  const repositoryCommit = f.commit('repo: Update build tooling');
  f.commit('repo:Update documentation');
  const notes = f.notes();
  assert.match(notes, /No changes since the previous release/);
  assert.doesNotMatch(notes, /Repository|repo:|Update build tooling|Update documentation/);
  assert.ok(!notes.includes(`/commit/${repositoryCommit}`));
  assert.ok(notes.includes('https://github.com/test/repo/compare/v0.1.0...v0.2.0'));
});

test('unknown titles remain visible and Markdown in titles is escaped', () => {
  const f = fixture();
  f.commit('Fix an old issue');
  f.commit('build: Update tooling');
  f.commit('app: Show [speed](https://example.com) <details>');
  const notes = f.notes();
  assert.match(notes, /## Other changes\n\n- Fix an old issue/);
  assert.ok(notes.includes('build: Update tooling'));
  assert.ok(notes.includes('Show \\[speed\\](https://example.com) \\<details\\>'));
});

test('empty ranges have explicit notes', () => {
  const f = fixture();
  assert.match(f.notes(), /No changes since the previous release/);
  assert.doesNotMatch(f.notes(), /## (App|Windows|Linux)/);
});

test('branch commits are included once while merge titles are omitted', () => {
  const f = fixture();
  git(['checkout', '-b', 'feature'], f.cwd);
  f.commit('app: Add board profile');
  git(['checkout', 'master'], f.cwd);
  git(['-c', 'core.hooksPath=/dev/null', 'merge', '--no-ff', 'feature', '-m', 'Merge feature'], f.cwd);
  const notes = f.notes();
  assert.equal(notes.match(/Add board profile/g)?.length, 1);
  assert.doesNotMatch(notes, /Merge feature/);
});


test('note ranges exclude target/later tags and unrelated history', () => {
  const f = fixture();
  f.commit('app: Add a feature before the first candidate');
  git(['tag', 'v0.2.0-rc.1'], f.cwd);
  f.commit('apple: Fix candidate startup');
  git(['tag', '-a', 'v0.2.0-rc.2', '-m', 'Candidate two'], f.cwd);
  git(['tag', 'v0.2.0'], f.cwd);
  git(['tag', 'v0.2.1-nightly.1.gabcdef0'], f.cwd);
  assert.equal(releaseNotesBase('v0.2.0-rc.2', 'HEAD', f.cwd), 'v0.2.0-rc.1');
  assert.equal(releaseNotesBase('v0.2.0', 'HEAD', f.cwd), 'v0.1.0');
  assert.equal(releaseNotesBase('v0.2.1-nightly.1.gabcdef0', 'HEAD', f.cwd), 'v0.2.0');
  git(['tag', 'v9.0.0'], f.cwd);
  assert.equal(releaseNotesBase('v0.2.0', 'HEAD', f.cwd), 'v0.1.0');
  assert.equal(releaseNotesBase('v0.2.0-rc.2', 'HEAD', f.cwd), 'v0.2.0-rc.1');
  git(['checkout', '-b', 'unrelated'], f.cwd);
  f.commit('app: Unmerged change');
  git(['tag', 'v0.2.1'], f.cwd);
  git(['checkout', 'master'], f.cwd);
  assert.equal(releaseNotesBase('v0.3.0', 'HEAD', f.cwd), 'v0.2.0');
});
