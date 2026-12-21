// The Prism App Store's place on this registry's Pages site: store/ (the store's source lives in store/, folded in
// from UOR-Foundation/prism-app-store with its history).
//
// The store is a Prism app. It is built in the workflow's own store job, which holds no secret and no write
// permission, from the index the publish job has just written; this file only lays out what that build made, and
// checks the whole Pages artifact before the deploy job, which builds nothing, publishes it.
//
//   store/index.html            a redirect into the holospace, naming the store's holo by its address
//   store/holo/<blake3>.holo    the store's holo, named by its BLAKE3; the ones earlier pages named are carried
//   store/holo/history.json     the holos this site still serves, newest first (eight at most)
//   store/index.txt             the SHA-256 of the registry view the catalog was written from
//   store/source.txt            the git tree of store/ the holo was built from
//   store/covers/<key>.jpg      each app's cover (tools/covers.mjs), so a later run need not picture it again
//   store/manifest.json         every file above with its SHA-256, so an unchanged store is carried, not rebuilt
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { blake3Hex, fetchWithin } from './util.mjs';

export const HOLOSPACE = 'https://hologram-technologies.github.io/holospace-shell/space.html';
export const HOLOS_KEPT = 8;
const HOLO_LIMIT = 64 * 1024 * 1024;
const HEX = /^[0-9a-f]{64}$/;

const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The redirect page the store's address serves: into the holospace, with the holo named by its address. */
export function redirectPage(hex, site) {
  const holo = `${site}/holo/${hex}.holo`;
  const to = `${HOLOSPACE}#app=blake3:${hex}&holo=${encodeURIComponent(holo)}`;
  return `<!doctype html><meta charset="utf-8"><title>Prism App Store</title><meta http-equiv="refresh" content="0;url=${to}"><link rel="canonical" href="${to}"><p><a href="${to}">Open the Prism App Store</a></p>\n`;
}

/**
 * The store's old address (UOR-Foundation/prism-app-store's Pages site), laid out for its last deploy: a page that
 * sends a visitor to the store's new address, and every holo the old site served, each checked against its address,
 * so a page cached before the move still finds its bytes. Returns the addresses kept.
 */
export async function layOutLegacy({ out, to, legacy, get = fetched }) {
  if (!/^https:\/\/[^\s"'<>]+$/.test(to ?? '')) throw new Error('name the store\'s new address');
  const kept = await earlierHolos([legacy], { get });
  if (!kept.length) throw new Error(`${legacy} serves no holo its page names: nothing to carry`);
  await mkdir(join(out, 'holo'), { recursive: true });
  for (const { hex, bytes } of kept) await writeFile(join(out, 'holo', `${hex}.holo`), bytes);
  await writeFile(join(out, 'holo', 'history.json'), `${JSON.stringify(kept.map((k) => k.hex), null, 2)}\n`);
  const index = await get(`${legacy.replace(/\/+$/, '')}/index.txt`);
  if (index) await writeFile(join(out, 'index.txt'), index);
  const page = `<!doctype html><meta charset="utf-8"><title>Prism App Store has moved</title><meta http-equiv="refresh" content="0;url=${to}"><link rel="canonical" href="${to}"><p>The Prism App Store has moved to <a href="${to}">${to}</a>.</p>\n`;
  await writeFile(join(out, 'index.html'), page);
  await writeFile(join(out, '404.html'), page);
  await writeFile(join(out, '.nojekyll'), '');
  return kept.map((k) => k.hex);
}

/** The holo address a store page (this one or the store's legacy one) redirects to, or null. */
export function addressOfPage(html) {
  return /app=blake3(?::|%3A)([0-9a-f]{64})/.exec(String(html ?? ''))?.[1] ?? null;
}

const fetched = async (url) => {
  try {
    const response = await fetchWithin(url, { cache: 'no-store' }, 30000);
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length <= HOLO_LIMIT ? bytes : null;
  } catch {
    return null;
  }
};

/**
 * The holos earlier store pages named, read from each base given: its holo/history.json when it has one, else the
 * one its page names (the legacy store at UOR-Foundation/prism-app-store has no history). Each is kept only when
 * its bytes are the BLAKE3 its name says. Returns [{ hex, bytes }], in the order found, no address twice.
 */
export async function earlierHolos(bases, { get = fetched } = {}) {
  const found = [];
  const seen = new Set();
  for (const base of bases.map((b) => b.replace(/\/+$/, ''))) {
    let listed = null;
    try { listed = JSON.parse(new TextDecoder().decode(await get(`${base}/holo/history.json`))); } catch { listed = null; }
    const page = Array.isArray(listed) ? null : addressOfPage(new TextDecoder().decode((await get(`${base}/`)) ?? new Uint8Array()));
    const hexes = (Array.isArray(listed) ? listed : page ? [page] : []).filter((h) => HEX.test(h ?? '')).slice(0, 64);
    for (const hex of hexes) {
      if (seen.has(hex)) continue;
      const bytes = await get(`${base}/holo/${hex}.holo`);
      if (!bytes || blake3Hex(bytes) !== hex) continue;
      seen.add(hex);
      found.push({ hex, bytes });
    }
  }
  return found;
}

async function filesUnder(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await filesUnder(path)));
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

/** Write manifest.json: every file of the store's site (but the manifest) with its SHA-256, by its path in lower case. */
export async function writeManifest(out) {
  const files = {};
  for (const path of (await filesUnder(out)).sort()) {
    const rel = relative(out, path).replaceAll('\\', '/');
    if (rel === 'manifest.json') continue;
    files[rel] = sha256Of(await readFile(path));
  }
  await writeFile(join(out, 'manifest.json'), `${JSON.stringify({ spec: 'prism-registry/store-manifest/1', files }, null, 2)}\n`);
  return files;
}

/**
 * Lay out the store's site in `out` from a prism-code build: `site` is the build's site folder (app/.prism/site),
 * `address` the holo's `blake3:<hex>` from the build's report, `index` the SHA-256 of the registry view the catalog
 * was written from, `source` the git tree of store/. `earlier` are the holos carried from earlier pages
 * (earlierHolos); `covers` a folder of covers to publish beside the store. Returns { hex, history }.
 */
export async function layOutStore({ out, site, address, index, source, siteUrl, earlier = [], covers = null }) {
  const hex = /^blake3:([0-9a-f]{64})$/.exec(address ?? '')?.[1];
  if (!hex) throw new Error(`the build names no holo address (${address})`);
  if (!HEX.test(index ?? '')) throw new Error('the catalog names no index SHA-256');
  if (!/^[0-9a-f]{40}$/.test(source ?? '')) throw new Error('name the git tree of store/');
  await mkdir(join(out, 'holo'), { recursive: true });
  for (const path of await filesUnder(site)) {
    const to = join(out, relative(site, path));
    await mkdir(dirname(to), { recursive: true });
    await copyFile(path, to);
  }
  const holo = await readFile(join(out, 'app.holo'));
  if (blake3Hex(holo) !== hex) throw new Error(`app.holo is blake3:${blake3Hex(holo)}, not the ${address} the build named`);
  await writeFile(join(out, 'holo', `${hex}.holo`), holo);
  const history = [hex];
  for (const kept of earlier) {
    if (history.length >= HOLOS_KEPT) break;
    if (history.includes(kept.hex) || blake3Hex(kept.bytes) !== kept.hex) continue;
    await writeFile(join(out, 'holo', `${kept.hex}.holo`), kept.bytes);
    history.push(kept.hex);
  }
  await writeFile(join(out, 'holo', 'history.json'), `${JSON.stringify(history, null, 2)}\n`);
  await writeFile(join(out, 'index.html'), redirectPage(hex, siteUrl.replace(/\/+$/, '')));
  await writeFile(join(out, 'index.txt'), `${index}\n`);
  await writeFile(join(out, 'source.txt'), `${source}\n`);
  if (covers) {
    await mkdir(join(out, 'covers'), { recursive: true });
    for (const name of (await readdir(covers).catch(() => [])).filter((n) => /^[0-9a-f]{64}\.jpg$/.test(n)).sort()) {
      await copyFile(join(covers, name), join(out, 'covers', name));
    }
  }
  await writeManifest(out);
  return { hex, history };
}

/**
 * Carry the published store into `out` unchanged, when it was built from the same index and the same store/ tree:
 * every file its manifest names, each refused unless its bytes are the SHA-256 the manifest says. Returns true when
 * carried, false when the store must be built (nothing published, built from something else, or a file missing or
 * altered). `index` and `source` are this run's.
 */
export async function carryStore({ out, siteUrl, index, source, get = fetched }) {
  const base = siteUrl.replace(/\/+$/, '');
  const text = async (path) => { const b = await get(`${base}/${path}`); return b ? new TextDecoder().decode(b) : null; };
  if ((await text('index.txt'))?.trim() !== index || (await text('source.txt'))?.trim() !== source) return false;
  let manifest;
  try { manifest = JSON.parse(await text('manifest.json')); } catch { return false; }
  const files = manifest?.files;
  if (!files || typeof files !== 'object') return false;
  const held = new Map();
  for (const [path, sha256] of Object.entries(files)) {
    if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(path) || path.split('/').some((p) => p === '..' || p === '.') || !HEX.test(sha256)) return false;
    const bytes = await get(`${base}/${path}`);
    if (!bytes || sha256Of(bytes) !== sha256) return false;
    held.set(path, bytes);
  }
  for (const [path, bytes] of held) {
    await mkdir(dirname(join(out, path)), { recursive: true });
    await writeFile(join(out, path), bytes);
  }
  await writeManifest(out);
  return true;
}

/** Fetch the covers the published store carries into `dir`, each named by its key; returns how many. */
export async function restoreCovers({ siteUrl, dir, get = fetched }) {
  const base = siteUrl.replace(/\/+$/, '');
  let files;
  try { files = JSON.parse(new TextDecoder().decode(await get(`${base}/manifest.json`))).files; } catch { return 0; }
  await mkdir(dir, { recursive: true });
  let restored = 0;
  for (const [path, sha256] of Object.entries(files ?? {})) {
    const name = /^covers\/([0-9a-f]{64}\.jpg)$/.exec(path)?.[1];
    if (!name || await stat(join(dir, name)).catch(() => null)) continue;
    const bytes = await get(`${base}/${path}`);
    if (!bytes || sha256Of(bytes) !== sha256) continue;
    await writeFile(join(dir, name), bytes);
    restored++;
  }
  return restored;
}

/**
 * Check the whole Pages artifact before it is deployed: the registry's pointer names a snapshot that is the SHA-256
 * it says, its canonical index is the BLAKE3 it says, every holo is the BLAKE3 its name says, and the store, when
 * present, was written from that very snapshot, redirects to a holo served beside it, and matches its manifest.
 * Throws with every problem found; returns a summary.
 */
export async function checkPages(dir) {
  const problems = [];
  const read = async (path) => readFile(join(dir, path)).catch(() => null);
  const pointerBytes = await read('index/current.json');
  let pointer = null;
  try { pointer = JSON.parse(new TextDecoder().decode(pointerBytes)); } catch { problems.push('index/current.json is missing or not JSON'); }
  if (pointer) {
    const view = await read(`index/${pointer.sha256}.json`);
    if (!view || sha256Of(view) !== pointer.sha256) problems.push(`index/${pointer.sha256}.json is not the SHA-256 the pointer names`);
    const canonical = await read(pointer.kappa ?? '');
    if (!canonical || `blake3:${blake3Hex(canonical)}` !== pointer.blake3) problems.push(`${pointer.kappa} is not the BLAKE3 the pointer names`);
  }
  let holos = 0;
  for (const folder of ['holo', 'store/holo']) {
    for (const name of await readdir(join(dir, folder)).catch(() => [])) {
      if (!name.endsWith('.holo')) continue;
      const hex = name.slice(0, -'.holo'.length);
      const bytes = await read(`${folder}/${name}`);
      if (!HEX.test(hex) || !bytes || blake3Hex(bytes) !== hex) problems.push(`${folder}/${name} is not the BLAKE3 its name says`);
      else holos++;
    }
  }
  let store = null;
  if (await stat(join(dir, 'store')).catch(() => null)) {
    const page = new TextDecoder().decode((await read('store/index.html')) ?? new Uint8Array());
    const hex = addressOfPage(page);
    const index = new TextDecoder().decode((await read('store/index.txt')) ?? new Uint8Array()).trim();
    if (!hex) problems.push('store/index.html names no holo');
    else if (!(await read(`store/holo/${hex}.holo`))) problems.push(`store/index.html names holo/${hex}.holo, which the store does not serve`);
    if (pointer && index !== pointer.sha256) problems.push(`the store was written from index ${index || 'none'}, not the ${pointer.sha256} this site publishes`);
    let history = null;
    try { history = JSON.parse(new TextDecoder().decode(await read('store/holo/history.json'))); } catch { problems.push('store/holo/history.json is missing or not JSON'); }
    if (Array.isArray(history)) {
      if (history[0] !== hex) problems.push('store/holo/history.json does not start with the holo the page names');
      if (history.length > HOLOS_KEPT) problems.push(`store/holo/history.json keeps ${history.length} holos, more than ${HOLOS_KEPT}`);
      for (const h of history) if (!(await read(`store/holo/${h}.holo`))) problems.push(`store/holo/history.json names ${h}, which the store does not serve`);
    }
    let manifest = null;
    try { manifest = JSON.parse(new TextDecoder().decode(await read('store/manifest.json'))); } catch { problems.push('store/manifest.json is missing or not JSON'); }
    for (const [path, sha256] of Object.entries(manifest?.files ?? {})) {
      const bytes = await read(`store/${path}`);
      if (!bytes || sha256Of(bytes) !== sha256) problems.push(`store/${path} is not the SHA-256 the store's manifest says`);
    }
    store = { holo: hex, index, kept: Array.isArray(history) ? history.length : 0 };
  }
  if (problems.length) throw new Error(`the Pages artifact is refused:\n- ${problems.join('\n- ')}`);
  return { pointer: pointer?.sha256 ?? null, holos, store };
}
