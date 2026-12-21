import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkProductionDist } from '../../scripts/check-production-dist.mjs';

function problemsFor(html) {
  const dir = mkdtempSync(join(tmpdir(), 'kcbs-dist-'));
  try {
    writeFileSync(join(dir, 'index.html'), html);
    return checkProductionDist(dir, join(dir, 'no-drafts')).problems;
  } finally { rmSync(dir, { recursive: true }); }
}

test('a clean production page passes', () => {
  assert.deepEqual(problemsFor('<!DOCTYPE html><title>KCBS</title>'), []);
});

test('the Nodding script or page version in production is refused', () => {
  assert.equal(problemsFor('<script src="https://nodding.pasadenaworks.com/v1/nodding.js" data-site="judgetool-marketing" defer></script>').length, 1);
  assert.equal(problemsFor('<meta name="nodding-version" content="0123456789abcdef">').length, 1);
});
