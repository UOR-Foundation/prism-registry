// The Prism App Store's place on the Pages site (src/store.mjs): laying it out, carrying earlier holos and an
// unchanged store, and checking the whole artifact before it is deployed. Offline: every fetch is a local map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addressOfPage, carryStore, checkPages, earlierHolos, HOLOS_KEPT, layOutLegacy, layOutStore, redirectPage, restoreCovers } from '../src/store.mjs';
import { blake3Hex } from '../src/util.mjs';

const SITE = 'https://example.github.io/prism-registry/store';
const LEGACY = 'https://example.github.io/prism-app-store';
const TREE = 'a'.repeat(40);
const enc = new TextEncoder();
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const holoOf = (n) => enc.encode(`holo ${n}`);
const hexOf = (n) => blake3Hex(holoOf(n));

/** A fetch over a map of URL to bytes; anything else answers as missing. */
const served = (map) => async (url) => map.get(url) ?? null;

/** A registry site as the publish job writes it: pointer, snapshot, canonical index and one holo. */
async function registrySite(dir) {
  const view = enc.encode(JSON.stringify({ apps: [] }));
  const canonical = enc.encode('{"apps":[]}');
  const pointer = { sha256: sha256(view), blake3: `blake3:${blake3Hex(canonical)}`, kappa: `kappa/${blake3Hex(canonical)}.json` };
  await mkdir(join(dir, 'index'), { recursive: true });
  await mkdir(join(dir, 'kappa'), { recursive: true });
  await mkdir(join(dir, 'holo'), { recursive: true });
  await writeFile(join(dir, 'index', `${pointer.sha256}.json`), view);
  await writeFile(join(dir, 'index', 'current.json'), JSON.stringify(pointer));
  await writeFile(join(dir, pointer.kappa), canonical);
  await writeFile(join(dir, 'holo', `${hexOf('app')}.holo`), holoOf('app'));
  return pointer;
}

/** What a prism-code build leaves in app/.prism/site. */
async function buildSite(dir, n = 'store') {
  await mkdir(join(dir, 'model'), { recursive: true });
  await writeFile(join(dir, 'app.holo'), holoOf(n));
  await writeFile(join(dir, 'index.html'), '<p>the page prism-code writes</p>');
  await writeFile(join(dir, 'model', 'x.json'), '{}');
  return `blake3:${hexOf(n)}`;
}

const root = await mkdtemp(join(tmpdir(), 'prism-registry-store-'));
test.after(() => rm(root, { recursive: true, force: true }));

test('the store is laid out beside the registry, its page names its holo by address, and the artifact checks', async () => {
  const site = join(root, 'one');
  const pointer = await registrySite(site);
  const address = await buildSite(join(root, 'one-build'));
  const laid = await layOutStore({ out: join(site, 'store'), site: join(root, 'one-build'), address, index: pointer.sha256, source: TREE, siteUrl: SITE });
  assert.equal(laid.hex, hexOf('store'));
  const page = await readFile(join(site, 'store', 'index.html'), 'utf8');
  assert.equal(addressOfPage(page), hexOf('store'));
  assert.ok(page.includes(encodeURIComponent(`${SITE}/holo/${hexOf('store')}.holo`)));
  assert.deepEqual(JSON.parse(await readFile(join(site, 'store', 'holo', 'history.json'), 'utf8')), [hexOf('store')]);
  const checked = await checkPages(site);
  assert.equal(checked.store.holo, hexOf('store'));
  assert.equal(checked.store.index, pointer.sha256);
});

test('a build whose holo is not the address it names is refused', async () => {
  const address = await buildSite(join(root, 'two-build'));
  await writeFile(join(root, 'two-build', 'app.holo'), holoOf('other'));
  await assert.rejects(layOutStore({ out: join(root, 'two'), site: join(root, 'two-build'), address, index: 'b'.repeat(64), source: TREE, siteUrl: SITE }), /not the blake3:/);
});

test('earlier holos are carried by address: the legacy page\'s, the new history\'s, never altered ones, eight at most', async () => {
  const map = new Map([
    [`${SITE}/holo/history.json`, enc.encode(JSON.stringify([hexOf(1), hexOf(2), hexOf('bad')]))],
    [`${SITE}/holo/${hexOf(1)}.holo`, holoOf(1)],
    [`${SITE}/holo/${hexOf(2)}.holo`, holoOf(2)],
    [`${SITE}/holo/${hexOf('bad')}.holo`, holoOf('swapped')],
    [`${LEGACY}/`, enc.encode(redirectPage(hexOf('legacy'), LEGACY))],
    [`${LEGACY}/holo/${hexOf('legacy')}.holo`, holoOf('legacy')],
  ]);
  const earlier = await earlierHolos([SITE, LEGACY], { get: served(map) });
  assert.deepEqual(earlier.map((e) => e.hex), [hexOf(1), hexOf(2), hexOf('legacy')]);

  const many = Array.from({ length: 12 }, (_, i) => ({ hex: hexOf(`m${i}`), bytes: holoOf(`m${i}`) }));
  const site = join(root, 'three');
  const pointer = await registrySite(site);
  const address = await buildSite(join(root, 'three-build'));
  const { history } = await layOutStore({ out: join(site, 'store'), site: join(root, 'three-build'), address, index: pointer.sha256, source: TREE, siteUrl: SITE, earlier: [...earlier, ...many] });
  assert.equal(history.length, HOLOS_KEPT);
  assert.deepEqual(history.slice(0, 4), [hexOf('store'), hexOf(1), hexOf(2), hexOf('legacy')]);
  await checkPages(site);
});

test('the artifact is refused when the store was written from another index, or a holo or file was altered', async () => {
  const site = join(root, 'four');
  await registrySite(site);
  const address = await buildSite(join(root, 'four-build'));
  await layOutStore({ out: join(site, 'store'), site: join(root, 'four-build'), address, index: 'c'.repeat(64), source: TREE, siteUrl: SITE });
  await assert.rejects(checkPages(site), /written from index c{64}/);

  const other = join(root, 'five');
  const pointer = await registrySite(other);
  await layOutStore({ out: join(other, 'store'), site: join(root, 'four-build'), address, index: pointer.sha256, source: TREE, siteUrl: SITE });
  await writeFile(join(other, 'store', 'holo', `${hexOf('store')}.holo`), holoOf('swapped'));
  await assert.rejects(checkPages(other), /store\/holo\/.*is not the BLAKE3 its name says/);
  await writeFile(join(other, 'store', 'holo', `${hexOf('store')}.holo`), holoOf('store'));
  await checkPages(other);
  await writeFile(join(other, 'store', 'model', 'x.json'), '{"changed":true}');
  await assert.rejects(checkPages(other), /store\/model\/x\.json is not the SHA-256/);
});

test('an unchanged store is carried file by file, and a changed index, source or file means a build', async () => {
  const site = join(root, 'six');
  const pointer = await registrySite(site);
  const address = await buildSite(join(root, 'six-build'));
  await mkdir(join(root, 'six-covers'), { recursive: true });
  await writeFile(join(root, 'six-covers', `${'d'.repeat(64)}.jpg`), 'jpeg');
  await layOutStore({ out: join(site, 'store'), site: join(root, 'six-build'), address, index: pointer.sha256, source: TREE, siteUrl: SITE, covers: join(root, 'six-covers') });
  const manifest = JSON.parse(await readFile(join(site, 'store', 'manifest.json'), 'utf8'));
  const map = new Map([[`${SITE}/manifest.json`, await readFile(join(site, 'store', 'manifest.json'))]]);
  for (const path of Object.keys(manifest.files)) map.set(`${SITE}/${path}`, await readFile(join(site, 'store', path)));

  const next = join(root, 'seven');
  await registrySite(next);
  assert.equal(await carryStore({ out: join(next, 'store'), siteUrl: SITE, index: pointer.sha256, source: TREE, get: served(map) }), true);
  await checkPages(next);
  assert.equal(await carryStore({ out: join(root, 'x1'), siteUrl: SITE, index: 'e'.repeat(64), source: TREE, get: served(map) }), false);
  assert.equal(await carryStore({ out: join(root, 'x2'), siteUrl: SITE, index: pointer.sha256, source: 'f'.repeat(40), get: served(map) }), false);
  map.set(`${SITE}/model/x.json`, enc.encode('{"altered":1}'));
  assert.equal(await carryStore({ out: join(root, 'x3'), siteUrl: SITE, index: pointer.sha256, source: TREE, get: served(map) }), false);

  const covers = join(root, 'restored');
  assert.equal(await restoreCovers({ siteUrl: SITE, dir: covers, get: served(map) }), 1);
  assert.equal(await readFile(join(covers, `${'d'.repeat(64)}.jpg`), 'utf8'), 'jpeg');
});

test('the old address\'s last site sends visitors to the new one and keeps serving the holo its page named', async () => {
  const map = new Map([
    [`${LEGACY}/`, enc.encode(redirectPage(hexOf('legacy'), LEGACY))],
    [`${LEGACY}/holo/${hexOf('legacy')}.holo`, holoOf('legacy')],
    [`${LEGACY}/index.txt`, enc.encode('7'.repeat(64))],
  ]);
  const out = join(root, 'legacy');
  assert.deepEqual(await layOutLegacy({ out, to: `${SITE}/`, legacy: LEGACY, get: served(map) }), [hexOf('legacy')]);
  assert.match(await readFile(join(out, 'index.html'), 'utf8'), new RegExp(`url=${SITE}/`));
  assert.equal(blake3Hex(await readFile(join(out, 'holo', `${hexOf('legacy')}.holo`))), hexOf('legacy'));
  map.set(`${LEGACY}/holo/${hexOf('legacy')}.holo`, holoOf('swapped'));
  await assert.rejects(layOutLegacy({ out: join(root, 'legacy2'), to: `${SITE}/`, legacy: LEGACY, get: served(map) }), /serves no holo/);
});
