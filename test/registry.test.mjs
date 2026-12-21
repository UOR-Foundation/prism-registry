// End to end on two local OCI layouts standing in for two independent nodes. Needs the network (GitHub's API and
// a clone) and Node 22. PRISM_TEST_REPO picks the app built from source (default trinityinvestor/Casino).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseMirror } from '../src/mirror.mjs';
import { runIndexer } from '../src/indexer.mjs';
import { readRegistry, storeView } from '../src/reader.mjs';

const REPO = process.env.PRISM_TEST_REPO ?? 'trinityinvestor/Casino';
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
  const fork = { fork: REPO, branch: 'main', upstream: 'UOR-Foundation/prism-registry' };
  const alone = await runIndexer({ mirrors: [], token, include: [], only: true, forks: [fork], dryRun: true });
  assert.equal(alone.index.apps.length, 1, JSON.stringify(alone.rejected));
  assert.equal(alone.index.apps[0].upstream, 'https://github.com/UOR-Foundation/prism-registry');
  const both = await runIndexer({ mirrors: [], token, include: ['UOR-Foundation/prism-registry'], only: true, forks: [fork], dryRun: true });
  // The registry hosts multiple apps. Its kernel must build from source and displace the fork.
  assert.ok(both.index.apps.some((app) => app.path === 'apps/uor-foundation/prism-registry/kernel' && app.origin.kind === 'source'), JSON.stringify(both.rejected));
  for (const app of both.index.apps) {
    assert.equal(app.repository.toLowerCase(), 'https://github.com/uor-foundation/prism-registry');
    assert.equal(app.upstream, undefined);
  }
});

test('the site goes on serving the snapshots its kernel keeps: intact ones, eight at most, so a kept pointer never names a missing one', async () => {
  const { createHash } = await import('node:crypto');
  const { mkdir, readFile } = await import('node:fs/promises');
  const { keepSnapshots } = await import('../src/site.mjs');
  const { ask } = await import('../src/kernel.mjs');
  const { blake3Of } = await import('../src/util.mjs');
  const enc = (text) => new TextEncoder().encode(text);
  const snapshot = (text) => { const view = enc(`view ${text}`), canonical = enc(`index ${text}`); return { view, canonical, sha256: createHash('sha256').update(view).digest('hex'), blake3: blake3Of(canonical) }; };
  const base = 'https://example.test/registry';
  const hex = (label) => label.slice(7);
  const serving = (snapshots, extra = []) => new Map([...snapshots.flatMap((s) => [[`${base}/index/${s.sha256}.json`, s.view], [`${base}/kappa/${hex(s.blake3)}.json`, s.canonical]]), ...extra]);
  const named = (s) => ({ sha256: s.sha256, blake3: s.blake3 });
  const one = snapshot('one'), two = snapshot('two'), three = snapshot('three');
  let live;
  const get = async (url) => live.get(url) ?? null;
  const out = await mkdtemp(join(tmpdir(), 'prism-site-'));
  try {
    // The decision is the kernel's own, a Prism app built and proved here: asked directly, it answers.
    assert.deepEqual([await ask('keep 000008 000001 000001'), await ask('keep 000009 000001 000001'), await ask('keep 000001 000000 000001'), await ask('keep 1 1 1')], ['keep', 'drop', 'drop', 'invalid request']);
    for (const dir of ['index', 'kappa']) await mkdir(join(out, dir), { recursive: true });
    // A site from before the history (a pointer only): the snapshot it names is kept.
    live = serving([one], [[`${base}/index/current.json`, enc(JSON.stringify(named(one)))]]);
    let history = await keepSnapshots({ out, siteBase: base, current: named(two), get });
    assert.deepEqual(history.map((entry) => entry.sha256), [two.sha256, one.sha256]);
    assert.deepEqual(new Uint8Array(await readFile(join(out, 'index', `${one.sha256}.json`))), one.view, 'the snapshot before is still served');
    // The next run: one was altered on the site, so it is dropped; two is carried forward.
    live = serving([two], [[`${base}/index/history.json`, enc(JSON.stringify(history))], [`${base}/index/${one.sha256}.json`, enc('altered')], [`${base}/kappa/${hex(one.blake3)}.json`, one.canonical]]);
    history = await keepSnapshots({ out, siteBase: base, current: named(three), get });
    assert.deepEqual(history.map((entry) => entry.sha256), [three.sha256, two.sha256]);
    // Ten intact earlier snapshots: eight are kept, the newest ones.
    const many = Array.from({ length: 10 }, (_, i) => snapshot(`many ${i}`));
    live = serving(many, [[`${base}/index/history.json`, enc(JSON.stringify(many.map(named)))]]);
    history = await keepSnapshots({ out, siteBase: base, current: named(three), get });
    assert.deepEqual(history.map((entry) => entry.sha256), [three.sha256, ...many.slice(0, 8).map((s) => s.sha256)]);
    // A site that does not answer keeps none.
    assert.equal((await keepSnapshots({ out, siteBase: base, current: named(three), get: async () => { throw new Error('offline'); } })).length, 1);
  } finally { await rm(out, { recursive: true, force: true }); }
});

test('a name resolves to the app its kernel gives it: the repository\'s own over a fork, and never an unverified one', async () => {
  const { readFile } = await import('node:fs/promises');
  const { writeNames } = await import('../src/site.mjs');
  const { ask } = await import('../src/kernel.mjs');
  // The decision is the kernel's own: asked directly, it answers.
  assert.deepEqual([await ask('name 000000 000001 000000'), await ask('name 000001 000001 000001'), await ask('name 000000 000001 000002'), await ask('name 000001 000000 000000'), await ask('name 1 1 0')], ['take', 'take', 'pass', 'pass', 'invalid request']);
  const label = (c) => `blake3:${c.repeat(64)}`;
  const app = (c, repository, upstream, passed = 2) => ({ address: label(c), sha256: `sha256:${c.repeat(64)}`, bytes: 10, repository: `https://github.com/${repository}`, ...(upstream ? { upstream: `https://github.com/${upstream}` } : {}), examples: { passed, total: 2 } });
  const index = { apps: [
    app('a', 'Fork/Serpent', 'Author/Serpent'),          // a fork listed for its upstream
    app('b', 'Author/Serpent'),                          // the upstream's own: takes the name from the fork
    app('c', 'Other/Serpent-Fork', 'Author/Serpent'),    // a later fork: passes
    app('d', 'Solo/Broken', null, 1),                    // an example fails: no name
    app('e', 'Ghost/Unserved'),                          // not served by this site: no name
  ] };
  const out = await mkdtemp(join(tmpdir(), 'prism-names-'));
  try {
    const names = await writeNames({ out, index, blake3: label('f'), served: (a) => (a.address === label('e') ? null : `https://example.test/holo/${a.address.slice(7)}.holo`) });
    assert.deepEqual(names, ['author/serpent', 'fork/serpent', 'other/serpent-fork']);
    const record = JSON.parse(await readFile(join(out, 'names', 'author', 'serpent.json'), 'utf8'));
    assert.deepEqual(record, { spec: 'prism/name/1', name: 'author/serpent', address: label('b'), holo: { url: `https://example.test/holo/${'b'.repeat(64)}.holo`, sha256: `sha256:${'b'.repeat(64)}`, bytes: 10 }, repository: 'https://github.com/Author/Serpent', index: label('f') });
    assert.equal(JSON.parse(await readFile(join(out, 'names', 'fork', 'serpent.json'), 'utf8')).address, label('a'), 'a fork keeps its own name');
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
