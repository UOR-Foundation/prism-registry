// A static, content-addressed copy of the registry for GitHub Pages: one more mirror, readable by any browser.
//
//   index/current.json        the pointer, in the very shape registry.uor.foundation serves (prism/index-pointer/2),
//                             so the Prism App Store's tools/catalog.mjs reads it by changing only its URL
//   index/<sha256>.json       the store's view (prism/index/1), immutable, named by its SHA-256 as the pointer says
//   kappa/<blake3>.json       the canonical index itself, named by its BLAKE3
//   holo/<address>.holo       every listed holo, named by its BLAKE3 address, so a source-built app opens anywhere
//   signals.json              stars, rejections and mirror health of the run that wrote the index
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { holoAt } from './mirror.mjs';
import { indexBytes, storeViewOf } from './entries.mjs';
import { blake3Of, say } from './util.mjs';

const hexOf = (label) => label.slice(label.indexOf(':') + 1);

export async function writeSite(read, mirrors, { out, base }) {
  const siteBase = base.replace(/\/+$/, '');
  await mkdir(join(out, 'index'), { recursive: true });
  await mkdir(join(out, 'kappa'), { recursive: true });
  await mkdir(join(out, 'holo'), { recursive: true });

  // The canonical index, byte for byte, named by its BLAKE3; refuse to publish one whose bytes do not match.
  const canonical = indexBytes(read.index);
  if (blake3Of(canonical) !== read.blake3) throw new Error(`the index re-encodes to ${blake3Of(canonical)}, not ${read.blake3}`);
  await writeFile(join(out, 'kappa', `${hexOf(read.blake3)}.json`), canonical);

  let copied = 0;
  for (const app of read.index.apps) {
    let bytes = null;
    for (const mirror of mirrors) if (!bytes) bytes = await holoAt(mirror, app.path, app.address);
    if (!bytes) { say(`site: no mirror served ${app.path} ${app.address}`); continue; }
    await writeFile(join(out, 'holo', `${hexOf(app.address)}.holo`), bytes);
    copied++;
  }

  const view = storeViewOf(read.index, read.signals, (path, address) => `${siteBase}/holo/${hexOf(address)}.holo`);
  view.index_blake3 = read.blake3;
  const viewBytes = new TextEncoder().encode(JSON.stringify(view));
  const sha256 = createHash('sha256').update(viewBytes).digest('hex');
  await writeFile(join(out, 'index', `${sha256}.json`), viewBytes);
  const pointer = { spec: 'prism/index-pointer/2', registry: siteBase, sha256, path: `${sha256}.json`, apps: view.apps.length, rejected: read.signals?.rejected?.length ?? 0, blake3: read.blake3, kappa: `kappa/${hexOf(read.blake3)}.json` };
  await writeFile(join(out, 'index', 'current.json'), `${JSON.stringify(pointer, null, 2)}\n`);
  await writeFile(join(out, 'signals.json'), `${JSON.stringify(read.signals ?? {}, null, 2)}\n`);
  await writeFile(join(out, '.nojekyll'), '');
  const rows = view.apps.map((a) => `<li><a href="${a.live}">${a.name.replace(/[<>&]/g, '')}</a> <code>${a.address_blake3}</code> ${a.examples.passed}/${a.examples.total}</li>`).join('\n');
  await writeFile(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Prism registry</title><h1>Prism registry</h1><p>Index <code>${read.blake3}</code>, ${view.apps.length} apps. <a href="index/current.json">index/current.json</a></p><ul>\n${rows}\n</ul>\n`);
  say(`site: ${view.apps.length} apps, ${copied} holos, index ${read.blake3}, store view sha256:${sha256}`);
  return pointer;
}
