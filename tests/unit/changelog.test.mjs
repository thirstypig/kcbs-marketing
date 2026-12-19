import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkChangelog, byDate } from '../../review/changelog-lib.js';

const real = JSON.parse(readFileSync(new URL('../../review/changelog.json', import.meta.url), 'utf8'));
const e = (extra = {}) => ({ date: '2026-12-18', title: 'Something changed', ...extra });

test('the real change log is valid and covers PRs 1 to 22', () => {
  assert.deepEqual(checkChangelog(real), []);
  const prs = new Set(real.flatMap((x) => x.prs || []));
  for (let n = 1; n <= 22; n++) assert.ok(prs.has(n), `PR ${n} missing`);
});

test('bad entries are refused, one problem each', () => {
  const cases = {
    'not a list': {},
    'bad date': [e({ date: '18 Dec 2026' })],
    'impossible date': [e({ date: '2026-13-40' })],
    'empty title': [e({ title: ' ' })],
    'bad page path': [e({ pages: ['/judge'] })],
    'bad from thread': [e({ from: { thread: 'judge', comment: 'c1' } })],
    'empty from comment': [e({ from: { thread: '/judge/', comment: '' } })],
    'bad pr': [e({ prs: [0] })],
    'details not text': [e({ details: 5 })],
  };
  for (const [name, data] of Object.entries(cases)) assert.ok(checkChangelog(data).length > 0, name);
  assert.deepEqual(checkChangelog([e({ pages: ['/judge/'], from: { thread: '/judge/', comment: 'c1' }, prs: [3], details: 'x' })]), []);
});

test('byDate: newest date first, file order kept within a date', () => {
  const out = byDate([e({ date: '2026-12-17', title: 'a' }), e({ title: 'b' }), e({ date: '2026-12-17', title: 'c' }), e({ title: 'd' })]);
  assert.deepEqual(out.map((g) => g.date), ['2026-12-18', '2026-12-17']);
  assert.deepEqual(out[0].entries.map((x) => x.title), ['b', 'd']);
  assert.deepEqual(out[1].entries.map((x) => x.title), ['a', 'c']);
});
