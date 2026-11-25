// Small shared pieces: BLAKE3 and canonical JSON from prism-code itself, so the registry hashes exactly as Prism does.
import { blake3Hex, canonicalJson } from 'prism-code';

export { blake3Hex };

const encoder = new TextEncoder();

/** Canonical JSON bytes: the same value always gives the same bytes, so the same BLAKE3. */
export const canonicalBytes = (value) => encoder.encode(canonicalJson(value));

/** `blake3:<hex>` of some bytes. */
export const blake3Of = (bytes) => `blake3:${blake3Hex(bytes)}`;

export const say = (...parts) => console.log(`[prism-registry] ${parts.join(' ')}`);

/** fetch with a deadline; never hangs a run. */
export async function fetchWithin(url, options = {}, ms = 20000) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(ms) });
}

/** Read a response body, refusing more than `limit` bytes. */
export async function bytesWithin(response, limit) {
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > limit) throw new Error(`${declared} bytes is over the ${limit} byte limit`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > limit) throw new Error(`${bytes.length} bytes is over the ${limit} byte limit`);
  return bytes;
}

/** Run `work` over `items`, `width` at a time. */
export async function pool(items, width, work) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i], i);
    }
  }));
  return results;
}

/** `owner/name` from a GitHub link, or ''. */
export const repoOf = (link) => (String(link ?? '').match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/) ?? [])[1] ?? '';

/** The kappa namespace an app's holos live in: prism/<owner>/<name>, lower case. */
export const namespaceOf = (fullName) => `prism/${fullName.toLowerCase()}`;
