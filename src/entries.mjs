// What the registry says about apps, in three documents.
//
// The index is the consensus: only what the holo's bytes and the build decide, canonical JSON, sorted, with no
// clock. Two honest runs over the same apps write the same bytes, so the same BLAKE3: mirrors agree exactly when
// their index BLAKE3s are equal, with no coordination.
//
// The signals are what moves: stars, rejections, when the run happened, which mirrors answered. Never part of
// the index's BLAKE3.
//
// The store's view adapts both to the `prism/index/1` shape the Prism App Store already reads.
import { createHash } from 'node:crypto';
import { canonicalBytes } from './util.mjs';

export const INDEX_SPEC = 'prism/kappa-index/1';
export const SIGNALS_SPEC = 'prism/registry-signals/1';
const HOLOSPACE = 'https://hologram-technologies.github.io/holospace-shell/space.html';

export const appPath = (fullName, dir = '') => `apps/${fullName.toLowerCase()}${dir ? `/${dir.toLowerCase()}` : ''}`;

/** One app's entry: a pure function of its verified holo and where it came from. */
/** `upstream` names the repository a fork stands in for, until that repository publishes the app itself. */
export function entryOf(fullName, verdict, origin, bytes, upstream = null) {
  return {
    repository: `https://github.com/${fullName}`,
    ...(upstream ? { upstream: `https://github.com/${upstream}` } : {}),
    path: appPath(fullName, origin.dir),
    name: verdict.name,
    description: verdict.description,
    address: verdict.address,
    fingerprint: verdict.fingerprint,
    application: verdict.application,
    model: verdict.model,
    guest: verdict.guest,
    view: verdict.view,
    container: verdict.container,
    bytes: verdict.bytes,
    sha256: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
    examples: verdict.examples,
    origin,
  };
}

/** The index: every verified app, sorted by repository, as canonical bytes. */
export function indexOf(entries, prismCode) {
  const apps = [...entries].sort((a, b) => a.path.localeCompare(b.path));
  return { spec: INDEX_SPEC, prismCode, apps };
}
export const indexBytes = (index) => canonicalBytes(index);

export function signalsOf({ index, at, prismCode, candidates, stars, rejected, mirrors }) {
  return { spec: SIGNALS_SPEC, index, at, prismCode, candidates, stars, rejected, mirrors };
}

/**
 * The index in the shape the Prism App Store reads (`prism/index/1`), so tools/catalog.mjs needs only its source
 * changed. `holoBase(path, address)` gives a URL a browser can fetch the holo from (a kappa node), or null.
 */
export function storeViewOf(index, signals, holoBase) {
  const stars = signals?.stars ?? {};
  const apps = index.apps.map((app) => {
    const fullName = app.repository.replace('https://github.com/', '');
    const url = holoBase(app.path, app.address) ?? (app.origin.kind === 'pages' ? new URL('app.holo', app.origin.live).href : null);
    const live = app.origin.kind === 'pages'
      ? app.origin.live
      : url ? `${HOLOSPACE}#app=${app.address}&holo=${encodeURIComponent(url)}` : app.repository;
    return {
      name: app.name,
      address: app.path.split('/').slice(2).join('-'),
      live,
      repository: app.repository,
      owner: (app.upstream ?? app.repository).replace('https://github.com/', '').split('/')[0],
      ...(app.upstream ? { upstream: app.upstream } : {}),
      purpose: app.description,
      proposition: null,
      fingerprint: app.fingerprint.slice('blake3:'.length),
      address_blake3: app.address,
      holo: url ? { url, sha256: app.sha256.slice('sha256:'.length), bytes: app.bytes } : null,
      examples: app.examples,
      stars: stars[fullName.toLowerCase()] ?? 0,
      icon: app.origin.kind === 'pages' ? new URL('icons/icon-192.png', app.origin.live).href : null,
      registered: true,
      rebuildable: app.origin.kind === 'source',
    };
  });
  apps.sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
  return { spec: 'prism/index/1', registry: 'prism-registry', apps, rejected: signals?.rejected?.length ?? 0 };
}
