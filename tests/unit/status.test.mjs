// Unit tests for the Review tab's status rules (review/status.js). No browser, no Worker.
//   node --test tests/unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageStatus } from '../../review/status.js';

const T0 = Date.UTC(2026, 11, 18, 12);
const e = (action, version, email = 'a@kcbs.us', minutesAgo = 0, note) => ({
  id: `${action}-${minutesAgo}`, thread: '/judge/', action, email,
  createdAt: new Date(T0 - minutesAgo * 60000).toISOString(),
  ...(version ? { version } : {}), ...(note ? { note } : {}),
});
const v1 = '1111111111111111', v2 = '2222222222222222';

test('no entries: draft', () => {
  assert.equal(pageStatus([], v1).state, 'draft');
});

test('newest ready or changes, no approval', () => {
  assert.equal(pageStatus([e('ready', v1)], v1).state, 'ready');
  const s = pageStatus([e('changes', v1, 'b@kcbs.us', 0, 'Fee is wrong')], v1);
  assert.equal(s.state, 'changes');
  assert.equal(s.latest.note, 'Fee is wrong');
});

test('approval for this version: approved', () => {
  const s = pageStatus([e('approve', v1, 'boss@kcbs.us')], v1);
  assert.equal(s.state, 'approved');
  assert.equal(s.approval.email, 'boss@kcbs.us');
  assert.deepEqual(s.flags, []);
});

test('changes after approval keep Approved, with a flag', () => {
  const s = pageStatus([e('changes', v1, 'b@kcbs.us', 1, 'Fix'), e('approve', v1, 'boss@kcbs.us', 5)], v1);
  assert.equal(s.state, 'approved');
  assert.equal(s.flags.length, 1);
  assert.equal(s.flags[0].note, 'Fix');
});

test('ready after approval is history only', () => {
  const s = pageStatus([e('ready', v1, 'b@kcbs.us', 1), e('approve', v1, 'boss@kcbs.us', 5)], v1);
  assert.equal(s.state, 'approved');
  assert.deepEqual(s.flags, []);
});

test('changes before the approval are not flags', () => {
  const s = pageStatus([e('approve', v1, 'boss@kcbs.us', 1), e('changes', v1, 'b@kcbs.us', 5)], v1);
  assert.deepEqual(s.flags, []);
});

test('approval of an earlier version: changed since approval', () => {
  const s = pageStatus([e('approve', v1, 'boss@kcbs.us')], v2);
  assert.equal(s.state, 'changed');
  assert.equal(s.earlierApproval.version, v1);
});

test('stale approval then a newer change request: changes, earlier approval kept', () => {
  const s = pageStatus([e('changes', undefined, 'b@kcbs.us', 1), e('approve', v1, 'boss@kcbs.us', 5)], v2);
  assert.equal(s.state, 'changes');
  assert.equal(s.earlierApproval.version, v1);
});

test('newest current approval wins over an older stale one', () => {
  const s = pageStatus([e('approve', v2, 'boss@kcbs.us', 1), e('approve', v1, 'boss@kcbs.us', 5)], v2);
  assert.equal(s.state, 'approved');
  assert.equal(s.approval.version, v2);
});

test('page without a version is never approved', () => {
  assert.equal(pageStatus([e('approve', v1)], null).state, 'changed');
});
