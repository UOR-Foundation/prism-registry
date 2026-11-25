// Reading the registry without trusting any mirror: fetch the index from each, check its BLAKE3, and report which
// mirrors agree. Agreement is equality of one hash, because the index is canonical.
import { readArtifact, holoUrl } from './mirror.mjs';
import { storeViewOf } from './entries.mjs';

const decode = (bytes) => JSON.parse(new TextDecoder().decode(bytes));

/** The index as each mirror holds it, and the one most mirrors agree on. */
export async function readRegistry(mirrors) {
  const views = await Promise.all(mirrors.map(async (mirror) => {
    try {
      const { bytes, blake3 } = await readArtifact(mirror, 'index');
      return { mirror, blake3, index: decode(bytes) };
    } catch (error) {
      return { mirror, error: String(error.message).slice(0, 200) };
    }
  }));
  const answered = views.filter((v) => v.blake3);
  if (!answered.length) throw new Error(`no mirror served an index: ${views.map((v) => `${v.mirror.spec}: ${v.error}`).join('; ')}`);
  const votes = new Map();
  for (const v of answered) votes.set(v.blake3, (votes.get(v.blake3) ?? 0) + 1);
  const [blake3, agreeing] = [...votes].sort((a, b) => b[1] - a[1])[0];
  const chosen = answered.find((v) => v.blake3 === blake3);
  let signals = null;
  for (const v of answered.filter((x) => x.blake3 === blake3)) {
    try {
      const s = decode((await readArtifact(v.mirror, 'signals')).bytes);
      if (s.index === blake3) { signals = s; break; }
    } catch {}
  }
  return {
    blake3,
    index: chosen.index,
    signals,
    agreement: { agreeing, answered: answered.length, mirrors: views.map((v) => ({ spec: v.mirror.spec, blake3: v.blake3 ?? null, error: v.error ?? null })) },
  };
}

/** The store's `prism/index/1` view, with holo URLs from the first mirror a browser can fetch from (a kappa node). */
export function storeView(read, mirrors) {
  const fetchable = mirrors.find((m) => holoUrl(m, 'x', 'blake3:0'));
  const view = storeViewOf(read.index, read.signals, (path, address) => (fetchable ? holoUrl(fetchable, path, address) : null));
  return { ...view, index_blake3: read.blake3, agreement: read.agreement };
}
