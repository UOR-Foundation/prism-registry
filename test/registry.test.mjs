// End to end on two local OCI layouts standing in for two independent nodes. Needs the network (GitHub's API and
// a clone) and Node 22. PRISM_TEST_REPO picks the app built from source (default humuhumu33/Casino).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseMirror } from '../src/mirror.mjs';
import { runIndexer } from '../src/indexer.mjs';
import { readRegistry, storeView } from '../src/reader.mjs';

const REPO = process.env.PRISM_TEST_REPO ?? 'humuhumu33/Casino';
const token = process.env.GITHUB_TOKEN ?? null;
const root = await mkdtemp(join(tmpdir(), 'prism-registry-test-'));
const a = parseMirror(`dir://${root.replaceAll('\\', '/')}/a`);
const b = parseMirror(`dir://${root.replaceAll('\\', '/')}/b`);
const run = (mirrors) => runIndexer({ mirrors, token, include: [REPO], only: true });

test.after(() => rm(root, { recursive: true, force: true }));

let first;
test('a first run builds the app from source, verifies it and writes both mirrors', async () => {
  first = await run([a, b]);
  assert.equal(first.index.apps.length, 1, JSON.stringify(first.rejected));
  const app = first.index.apps[0];
  assert.equal(app.origin.kind, 'source');
  assert.match(app.address, /^blake3:[0-9a-f]{64}$/);
  assert.equal(app.examples.passed, app.examples.total);
  assert.deepEqual(first.mirrors.map((m) => [m.ok, m.pushed]), [[true, 1], [true, 1]]);
});

test('a second run over the same commit writes the same index BLAKE3 and pushes nothing', async () => {
  const second = await run([a, b]);
  assert.equal(second.blake3, first.blake3);
  assert.deepEqual(second.mirrors.map((m) => m.pushed + m.healed), [0, 0]);
});

test('a wiped mirror is healed from the other, by BLAKE3, with no rebuild', async () => {
  await rm(join(root, 'b'), { recursive: true, force: true });
  const third = await run([a, b]);
  assert.equal(third.blake3, first.blake3);
  assert.deepEqual(third.mirrors.map((m) => [m.pushed, m.healed]), [[0, 0], [0, 1]]);
});

test('readers agree across mirrors, and the store view lists the app', async () => {
  const read = await readRegistry([a, b]);
  assert.equal(read.blake3, first.blake3);
  assert.equal(read.agreement.agreeing, 2);
  const view = storeView(read, [a, b]);
  assert.equal(view.apps.length, 1);
  assert.equal(view.apps[0].repository.toLowerCase(), `https://github.com/${REPO}`.toLowerCase());
  assert.match(view.apps[0].fingerprint, /^[0-9a-f]{64}$/);
});

test('a corrupted mirror is refused by its digest, and the reader answers from the other', async () => {
  const blobs = join(root, 'b', 'index', 'blobs', 'sha256');
  for (const name of await readdir(blobs)) await writeFile(join(blobs, name), 'tampered');
  const read = await readRegistry([a, b]);
  assert.equal(read.blake3, first.blake3);
  assert.equal(read.agreement.answered, 1);
  assert.ok(read.agreement.mirrors.find((m) => m.spec === b.spec).error);
});

test('a fork is listed for its upstream, and dropped once the upstream is listed itself', async () => {
  const fork = { fork: REPO, branch: 'main', upstream: 'UOR-Foundation/prism-app-store' };
  const alone = await runIndexer({ mirrors: [], token, include: [], only: true, forks: [fork], dryRun: true });
  assert.equal(alone.index.apps.length, 1, JSON.stringify(alone.rejected));
  assert.equal(alone.index.apps[0].upstream, 'https://github.com/UOR-Foundation/prism-app-store');
  const both = await runIndexer({ mirrors: [], token, include: ['UOR-Foundation/prism-app-store'], only: true, forks: [fork], dryRun: true });
  assert.deepEqual(both.index.apps.map((a) => a.repository.toLowerCase()), ['https://github.com/uor-foundation/prism-app-store']);
});
