import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { needsEntry, addsEntry } from '../../scripts/check-changelog.mjs';

const run = (...files) => spawnSync('node', ['scripts/check-changelog.mjs', '--files', files.join(',')], { encoding: 'utf8' });

test('needsEntry: docs, tests and CI alone need no log entry', () => {
  assert.equal(needsEntry(['docs/x.md', 'tests/unit/a.test.mjs', '.github/workflows/check.yml', 'STATUS.md']), false);
  assert.equal(needsEntry([]), false);
});

test('needsEntry: anything reviewers can see does', () => {
  for (const f of ['review/review.js', 'src/pages/x.astro', 'public/images/a.jpg', 'worker/src/index.js', 'drafts/blog/a.md'])
    assert.equal(needsEntry([f]), true, f);
});

test('the check fails a site change without a log entry, and passes with one', () => {
  const bad = run('review/review.js');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /review\/changelog\.json/);
  assert.equal(run('review/review.js', 'review/changelog.json').status, 0);
  assert.equal(run('docs/a.md').status, 0);
});

test('addsEntry: the log must gain a new entry, not just be touched', () => {
  const a = { date: '2026-12-18', title: 'A' }, b = { date: '2026-12-18', title: 'B' };
  assert.equal(addsEntry([a], [b, a]), true);
  assert.equal(addsEntry([], [a]), true);
  assert.equal(addsEntry([a], [a]), false, 'unchanged (whitespace only)');
  assert.equal(addsEntry([a, b], [b]), false, 'only removed one');
  assert.equal(addsEntry([a], [{ ...a, details: 'more' }]), true, 'an edited entry counts');
});
