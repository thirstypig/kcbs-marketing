import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkQuestions, questionsFor, tally, orphanedQuestions, OTHER, ID_RE } from '../../review/questions-lib.js';

const real = JSON.parse(readFileSync(new URL('../../review/questions.json', import.meta.url), 'utf8'));
const q = (id, choices = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], extra = {}) => ({ id, text: `Question ${id}?`, asked: '2026-12-18', why: 'Because.', choices, ...extra });

test('the real questions.json is valid, with 7 questions', () => {
  assert.deepEqual(checkQuestions(real), []);
  assert.equal(Object.values(real).flat().length, 7);
});

test('bad question files are refused, one problem each', () => {
  const cases = {
    'duplicate id across pages': { '/x/': [q('one')], '/y/': [q('one')] },
    'bad id': { '/x/': [q('Ads Launch')] },
    'one choice': { '/x/': [q('one', [{ id: 'a', label: 'A' }])] },
    'two suggested': { '/x/': [q('one', [{ id: 'a', label: 'A', suggested: true }, { id: 'b', label: 'B', suggested: true }])] },
    'duplicate choice id': { '/x/': [q('one', [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }])] },
    'choice id other': { '/x/': [q('one', [{ id: 'a', label: 'A' }, { id: 'other', label: 'B' }])] },
    'empty text': { '/x/': [q('one', undefined, { text: ' ' })] },
    'not a list': { '/x/': 'nope' },
  };
  for (const [name, data] of Object.entries(cases)) assert.ok(checkQuestions(data).length > 0, name);
});

test('questionsFor gives the page questions, each ending with "Something else"', () => {
  const qs = questionsFor(real, '/advertisers/');
  assert.equal(qs.length, 6);
  for (const x of qs) assert.deepEqual(x.choices.at(-1), OTHER);
  assert.equal(OTHER.label, 'Something else (say in the comment)');
  assert.deepEqual(questionsFor(real, '/nope/'), []);
  assert.equal(real['/advertisers/'][0].choices.length + 0, real['/advertisers/'][0].choices.length, 'source not mutated');
  assert.ok(!real['/advertisers/'][0].choices.some((c) => c.id === 'other'));
  assert.ok(ID_RE.test('ads-launch') && !ID_RE.test('Ads'));
});

const ans = (email, choice, t, question = 'qq', comment) => ({ id: `${email}-${t}`, question, choice, email, createdAt: `2026-12-18T10:0${t}:00Z`, ...(comment ? { comment } : {}) });
const QQ = { id: 'qq', text: 'Q?', choices: [{ id: 'launch', label: 'L' }, { id: 'wait', label: 'W' }, OTHER] };

test('tally: latest answer per person counts; earlier ones are history', () => {
  const t = tally(QQ, [ans('a', 'wait', 1), ans('b', 'wait', 3), ans('a', 'launch', 2), ans('z', 'wait', 4, 'other-q')]);
  assert.deepEqual(t.counts, { launch: 1, wait: 1 });
  assert.deepEqual(t.current.map((x) => x.email), ['b', 'a']);
  assert.deepEqual(t.earlier.map((x) => x.id), ['a-1']);
  assert.deepEqual(t.orphaned, []);
});

test('tally: an answer whose choice is gone is set aside, not counted', () => {
  const t = tally(QQ, [ans('a', 'gone', 2), ans('b', 'wait', 1)]);
  assert.deepEqual(t.counts, { wait: 1 });
  assert.deepEqual(t.orphaned.map((x) => x.email), ['a']);
  assert.deepEqual(t.current.map((x) => x.email), ['b']);
});

test('orphanedQuestions: answers to questions no longer in the file', () => {
  const out = orphanedQuestions([QQ], [ans('a', 'wait', 1), ans('b', 'x', 2, 'old-q')]);
  assert.deepEqual(out.map((x) => x.question), ['old-q']);
});

// ---- Final review fixes --------------------------------------------------------------

test('tally: history stays visible when the latest answer points to a removed choice', () => {
  const t = tally(QQ, [ans('a', 'launch', 1), ans('a', 'wait', 2), ans('a', 'gone', 3)]);
  assert.deepEqual(t.orphaned.map((x) => x.id), ['a-3']);
  assert.deepEqual(t.earlier.map((x) => x.id), ['a-2', 'a-1']);
});

test('checkQuestions also refuses bad page paths, more than 4 choices, and a non-true suggested', () => {
  const four = [1, 2, 3, 4, 5].map((n) => ({ id: `c${n}`, label: `C${n}` }));
  assert.ok(checkQuestions({ '/advertisers': [q('one')] }).length > 0, 'no trailing slash');
  assert.ok(checkQuestions({ '/x/': [q('one', four)] }).length > 0, '5 choices');
  assert.ok(checkQuestions({ '/x/': [q('one', [{ id: 'a', label: 'A', suggested: 'yes' }, { id: 'b', label: 'B' }])] }).length > 0, 'suggested "yes"');
  assert.deepEqual(checkQuestions({ '/x/': [q('one', four.slice(0, 4))] }), []);
});

test('every question says when it was asked and why', () => {
  for (const qs of Object.values(real)) for (const x of qs) {
    assert.match(x.asked, /^\d{4}-\d{2}-\d{2}$/, x.id);
    assert.ok(x.why && x.why.trim().length > 20, x.id);
  }
  const page = (extra) => ({ '/blog/': [q('x', undefined, extra)] });
  assert.deepEqual(checkQuestions(page({})), []);
  for (const bad of [{ asked: undefined }, { asked: '18 Dec' }, { asked: '2026-02-30' }, { why: undefined }, { why: '  ' }])
    assert.ok(checkQuestions(page(bad)).length > 0, JSON.stringify(bad));
});
