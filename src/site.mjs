// A static, content-addressed copy of the registry for GitHub Pages: one more mirror, readable by any browser.
//
//   index/current.json        the pointer, in the very shape registry.uor.foundation serves (prism/index-pointer/2),
//                             so the Prism App Store's tools/catalog.mjs reads it by changing only its URL
//   index/<sha256>.json       the store's view (prism/index/1), immutable, named by its SHA-256 as the pointer says
//   kappa/<blake3>.json       the canonical index itself, named by its BLAKE3
//   index/history.json        the snapshots this site still serves, newest first: [{ sha256, blake3 }]
//   holo/<address>.holo       every listed holo, named by its BLAKE3 address, so a source-built app opens anywhere
//   names/<owner>/<repo>.json the app a name resolves to (prism/name/1), in lower case: its address and where this
//                             site serves its holo. One small file, so `prism-code run <owner>/<repo>` asks once
//   signals.json              stars, rejections and mirror health of the run that wrote the index
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { holoAt } from './mirror.mjs';
import { indexBytes, storeViewOf } from './entries.mjs';
import { blake3Of, say } from './util.mjs';
import { keepsSnapshot, takesName } from './kernel.mjs';

const hexOf = (label) => label.slice(label.indexOf(':') + 1);

/**
 * Copy the snapshots the published site still serves into the site being written, and write index/history.json.
 *
 * A browser may keep index/current.json for ten minutes (GitHub Pages' cache), and a reader that follows a kept
 * pointer must still find the snapshot it names; the site is written afresh on every run, so without this the
 * snapshot before is gone the moment a new one is published.
 *
 * Which are kept is the registry kernel's decision (kernel/, a Prism app; kernel.mjs asks it): asked with each
 * snapshot's place and whether its two files are the bytes their names say, it answers keep or drop. Lean's kernel
 * proves that an altered snapshot is never kept, that no more than eight are, and that every intact one within that
 * is. This function only fetches, hashes and writes. `get(url)` resolves to bytes, or null when the site does not
 * answer; a site that was never published keeps nothing. Returns the history written.
 */
export async function keepSnapshots({ out, siteBase, current, get, keeps = keepsSnapshot }) {
  const read = async (path) => { try { return await get(`${siteBase}/${path}`); } catch { return null; } };
  const json = async (path) => { try { return JSON.parse(new TextDecoder().decode(await read(path))); } catch { return null; } };
  // A site from before the history names one snapshot, by its pointer.
  const listed = await json('index/history.json');
  const pointer = Array.isArray(listed) ? null : await json('index/current.json');
  const earlier = Array.isArray(listed) ? listed : pointer ? [{ sha256: pointer.sha256, blake3: pointer.blake3 }] : [];
  const history = [current];
  // No more are asked about than a history could ever list.
  for (const entry of earlier.slice(0, 64)) {
    if (!/^[0-9a-f]{64}$/.test(entry?.sha256 ?? '') || !/^blake3:[0-9a-f]{64}$/.test(entry?.blake3 ?? '') || history.some((kept) => kept.sha256 === entry.sha256)) continue;
    const view = await read(`index/${entry.sha256}.json`);
    const canonical = await read(`kappa/${hexOf(entry.blake3)}.json`);
    const decided = await keeps({
      position: history.length,
      view: !!view && createHash('sha256').update(view).digest('hex') === entry.sha256,
      index: !!canonical && blake3Of(canonical) === entry.blake3,
    });
    if (!decided) continue;
    await writeFile(join(out, 'index', `${entry.sha256}.json`), view);
    await writeFile(join(out, 'kappa', `${hexOf(entry.blake3)}.json`), canonical);
    history.push({ sha256: entry.sha256, blake3: entry.blake3 });
  }
  await writeFile(join(out, 'index', 'history.json'), `${JSON.stringify(history, null, 2)}\n`);
  return history;
}

const nameOf = (repository) => {
  const m = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/.exec(repository ?? '');
  return m && m[2] !== '.' && m[2] !== '..' ? `${m[1]}/${m[2]}`.toLowerCase() : null;
};

/**
 * Write names/<owner>/<repo>.json for every name an app of the index claims: its own repository's, and its upstream's
 * when it is listed from a fork. `served(app)` is where this site serves the app's holo, or null when it does not.
 *
 * Which app a name resolves to is the registry kernel's decision (kernel/, asked through kernel.mjs): each app that
 * claims the name is asked about in the index's order, with whether it is the repository's own, whether every example
 * of it gives its recorded answer, and what holds the name so far; the last one answered take has it. Lean's kernel
 * proves that an unverified app never takes a name, that a fork takes one only while nothing holds it, and that
 * nothing takes it from the repository's own. This function only reads the index and writes. Returns the names written.
 */
export async function writeNames({ out, index, blake3, served, takes = takesName }) {
  const claims = new Map();
  for (const app of index.apps) {
    const url = served(app);
    if (!url) continue;
    for (const [name, own] of [[nameOf(app.repository), true], [nameOf(app.upstream), false]]) {
      if (name) claims.set(name, [...(claims.get(name) ?? []), { app, own, url }]);
    }
  }
  const written = [];
  for (const [name, claimed] of [...claims].sort(([a], [b]) => (a < b ? -1 : 1))) {
    let held = 0;
    let holder = null;
    for (const claim of claimed) {
      const verified = claim.app.examples?.total > 0 && claim.app.examples.passed === claim.app.examples.total;
      if (!(await takes({ own: claim.own, verified, held }))) continue;
      held = claim.own ? 2 : 1;
      holder = claim;
    }
    if (!holder) continue;
    const { app, url } = holder;
    const record = { spec: 'prism/name/1', name, address: app.address, holo: { url, sha256: app.sha256, bytes: app.bytes }, repository: app.repository, index: blake3 };
    await mkdir(join(out, 'names', name.split('/')[0]), { recursive: true });
    await writeFile(join(out, 'names', `${name}.json`), `${JSON.stringify(record, null, 2)}\n`);
    written.push(name);
  }
  return written;
}

const published = async (url) => {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
};

export async function writeSite(read, mirrors, { out, base, get = published }) {
  const siteBase = base.replace(/\/+$/, '');
  await mkdir(join(out, 'index'), { recursive: true });
  await mkdir(join(out, 'kappa'), { recursive: true });
  await mkdir(join(out, 'holo'), { recursive: true });

  // The canonical index, byte for byte, named by its BLAKE3; refuse to publish one whose bytes do not match.
  const canonical = indexBytes(read.index);
  if (blake3Of(canonical) !== read.blake3) throw new Error(`the index re-encodes to ${blake3Of(canonical)}, not ${read.blake3}`);
  await writeFile(join(out, 'kappa', `${hexOf(read.blake3)}.json`), canonical);

  let copied = 0;
  const servedHere = new Set();
  for (const app of read.index.apps) {
    let bytes = null;
    for (const mirror of mirrors) if (!bytes) bytes = await holoAt(mirror, app.path, app.address);
    if (!bytes) { say(`site: no mirror served ${app.path} ${app.address}`); continue; }
    await writeFile(join(out, 'holo', `${hexOf(app.address)}.holo`), bytes);
    servedHere.add(app.address);
    copied++;
  }

  const view = storeViewOf(read.index, read.signals, (path, address) => `${siteBase}/holo/${hexOf(address)}.holo`);
  view.index_blake3 = read.blake3;
  const viewBytes = new TextEncoder().encode(JSON.stringify(view));
  const sha256 = createHash('sha256').update(viewBytes).digest('hex');
  await writeFile(join(out, 'index', `${sha256}.json`), viewBytes);
  const pointer = { spec: 'prism/index-pointer/2', registry: siteBase, sha256, path: `${sha256}.json`, apps: view.apps.length, rejected: read.signals?.rejected?.length ?? 0, blake3: read.blake3, kappa: `kappa/${hexOf(read.blake3)}.json` };
  await writeFile(join(out, 'index', 'current.json'), `${JSON.stringify(pointer, null, 2)}\n`);
  const history = await keepSnapshots({ out, siteBase, current: { sha256, blake3: read.blake3 }, get });
  const names = await writeNames({ out, index: read.index, blake3: read.blake3, served: (app) => (servedHere.has(app.address) ? `${siteBase}/holo/${hexOf(app.address)}.holo` : null) });
  await writeFile(join(out, 'signals.json'), `${JSON.stringify(read.signals ?? {}, null, 2)}\n`);
  await writeFile(join(out, '.nojekyll'), '');
  const rows = view.apps.map((a) => `<li><a href="${a.live}">${a.name.replace(/[<>&]/g, '')}</a> <code>${a.address_blake3}</code> ${a.examples.passed}/${a.examples.total}</li>`).join('\n');
  await writeFile(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Prism registry</title><h1>Prism registry</h1><p>Index <code>${read.blake3}</code>, ${view.apps.length} apps. <a href="index/current.json">index/current.json</a></p><ul>\n${rows}\n</ul>\n`);
  say(`site: ${view.apps.length} apps, ${copied} holos, index ${read.blake3}, store view sha256:${sha256}, ${history.length - 1} earlier snapshots kept, ${names.length} names`);
  return pointer;
}
