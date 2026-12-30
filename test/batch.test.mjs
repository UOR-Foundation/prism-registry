// The three-job run (discover, build, publish) on two local OCI layouts, and the checks the publish job makes on what
// the build job hands it. Needs the network for one clone (no GitHub API) and Node 22. PRISM_TEST_REPO picks the app
// (default trinityinvestor/Casino), PRISM_TEST_BRANCH its default branch (default main).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { headOf } from '../src/discover.mjs';
import { parseMirror } from '../src/mirror.mjs';
import { buildBatch, previousIndex, publishBatch, starsOf } from '../src/indexer.mjs';
import { checkBatch, readBatch, readCandidates, writeBatch, writeCandidates } from '../src/batch.mjs';
import { readRegistry } from '../src/reader.mjs';

const REPO = process.env.PRISM_TEST_REPO ?? 'trinityinvestor/Casino';
const BRANCH = process.env.PRISM_TEST_BRANCH ?? 'main';
const root = await mkdtemp(join(tmpdir(), 'prism-registry-batch-'));
const a = parseMirror(`dir://${root.replaceAll('\\', '/')}/a`);
const b = parseMirror(`dir://${root.replaceAll('\\', '/')}/b`);
const mirrors = [a, b];
const candidate = { fullName: REPO, defaultBranch: BRANCH, head: await headOf(REPO, BRANCH), stars: 3, pages: null, pagesAll: [], found: ['listed'] };
const candidatesFile = join(root, 'candidates.json');
const sha256 = await writeCandidates(candidatesFile, [candidate]);

/** Hand a batch over as the workflow does, through files, and check it as the publish job would. */
async function handOver(batch, name, edit = async () => {}) {
  const dir = join(root, name);
  await writeBatch(dir, batch);
  await edit(dir);
  return checkBatch(await readBatch(dir), await readCandidates(candidatesFile, sha256), await previousIndex(mirrors));
}
// `built` was made over an empty registry; these edits also name the index the mirrors serve now, so that the check
// they are meant to meet is the one that refuses them.
const editJson = (change) => async (dir) => {
  const file = join(dir, 'batch.json');
  const batch = JSON.parse(await readFile(file, 'utf8'));
  batch.previous = first.blake3;
  change(batch);
  await writeFile(file, JSON.stringify(batch));
};

test.after(() => rm(root, { recursive: true, force: true }));

let built;
let first;
test('a batch built with no token, handed over through files and checked, publishes to both mirrors', async () => {
  assert.match(candidate.head ?? '', /^[0-9a-f]{40}$/);
  built = await buildBatch({ mirrors, candidates: [candidate] });
  assert.equal(built.entries.length, 1, JSON.stringify(built.rejected));
  const checked = await handOver(built, 'first');
  first = await publishBatch({ mirrors, batch: checked, stars: starsOf([candidate]) });
  assert.deepEqual(first.mirrors.map((m) => [m.ok, m.pushed]), [[true, 1], [true, 1]]);
  const read = await readRegistry(mirrors);
  assert.equal(read.blake3, first.blake3);
  assert.equal(read.signals.stars[REPO.toLowerCase()], 3);
});

test('the next run keeps the entry with no rebuild, and the check admits it from the previous index', async () => {
  const again = await buildBatch({ mirrors, candidates: [candidate] });
  assert.equal(again.fresh.size, 0);
  const checked = await handOver(again, 'kept');
  const second = await publishBatch({ mirrors, batch: checked });
  assert.equal(second.blake3, first.blake3);
  assert.deepEqual(second.mirrors.map((m) => m.pushed + m.healed), [0, 0]);
});

test('a batch built over another index than the mirrors now serve is refused', async () => {
  await assert.rejects(handOver(built, 'moved'), /mirrors now serve/);
});

test('an entry the build changed is refused: it is not the entry its holo gives', async () => {
  await assert.rejects(handOver(built, 'renamed', editJson((x) => { x.entries[0].name = 'Something else'; })), /not the one its holo gives|neither built this run/);
});

test('an entry for a repository discovery never found is refused', async () => {
  await assert.rejects(handOver(built, 'stranger', editJson((x) => {
    x.entries[0].repository = 'https://github.com/someone/else';
  })), /discovery found no such repository/);
});

test('a holo swapped for other bytes is refused by its address', async () => {
  await assert.rejects(handOver(built, 'swapped', async (dir) => {
    await editJson(() => {})(dir);
    const batch = JSON.parse(await readFile(join(dir, 'batch.json'), 'utf8'));
    await writeFile(join(dir, 'holos', batch.holos[batch.entries[0].path]), 'not a holo');
  }), /bytes are not its address/);
});

test('an entry kept for a commit discovery no longer sees is refused', async () => {
  const kept = await buildBatch({ mirrors, candidates: [candidate] });
  await assert.rejects(handOver(kept, 'stale', editJson((x) => { x.entries[0].origin.commit = '0'.repeat(40); })), /default branch is at/);
});

test('a candidates file the build job changed is refused by its SHA-256', async () => {
  const changed = join(root, 'changed.json');
  await writeCandidates(changed, [{ ...candidate, fullName: 'someone/else' }]);
  await assert.rejects(readCandidates(changed, sha256), /not the candidates file/);
});

test('the build command refuses to run beside a token', async () => {
  const run = promisify(execFile);
  const bin = fileURLToPath(new URL('../bin/prism-registry.mjs', import.meta.url));
  await assert.rejects(
    run(process.execPath, [bin, 'build', '--candidates', candidatesFile, '--emit', join(root, 'never')], { env: { PATH: process.env.PATH ?? '', HOME: root, GITHUB_TOKEN: 'x' } }),
    (error) => /refuses to run with GITHUB_TOKEN set/.test(error.stderr),
  );
});
