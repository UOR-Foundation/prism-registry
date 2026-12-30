import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyRegeneration } from './check-project.mjs';

test('isolated regeneration rejects drift, writer failure and symlink, preserving source bytes', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'holo-search-gate-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const evidence = join(root, 'CONFORMANCE.md');
  const recipe = join(root, 'Justfile');
  writeFileSync(evidence, 'original\n');
  writeFileSync(recipe, 'model-write:\n    @true\n');
  verifyRegeneration(root);
  process.env.HOLO_SEARCH_GATE_PRIVATE_TEST = 'not passed to child';
  try {
    writeFileSync(recipe, 'model-write:\n    @test -z "${HOLO_SEARCH_GATE_PRIVATE_TEST-}"\n');
    verifyRegeneration(root);
  } finally {
    delete process.env.HOLO_SEARCH_GATE_PRIVATE_TEST;
  }
  writeFileSync(recipe, "model-write:\n    @printf 'changed\\n' > CONFORMANCE.md\n");
  assert.throws(() => verifyRegeneration(root), /stale after isolated regeneration/);
  assert.equal(readFileSync(evidence, 'utf8'), 'original\n');
  writeFileSync(recipe, 'model-write:\n    @false\n');
  assert.throws(() => verifyRegeneration(root), /model-write failed/);
  writeFileSync(recipe, 'model-write:\n    @true\n');
  symlinkSync(evidence, join(root, 'linked.md'));
  assert.throws(() => verifyRegeneration(root), /symlink/);
  assert.equal(readFileSync(evidence, 'utf8'), 'original\n');
});
