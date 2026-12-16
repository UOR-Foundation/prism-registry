// Carrying a run between jobs that do not trust each other.
//
// The scheduled workflow discovers, builds and publishes in three jobs. The build job runs every app's build and holds
// no token; the publish job holds the mirror tokens and runs no build. What the build job hands over, a batch, is
// therefore treated as written by whichever app build ran last: the publish job checks every entry against the
// candidates the discover job found (passed with a SHA-256 the build job cannot change), the previous index it reads
// itself, and, for every holo built this run, the holo's own bytes and verdict. A batch that fails any check is refused
// whole, so a mirror is written only with what the checks admit.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PRISM_CODE_VERSION, HOLO_LIMIT } from './acquire.mjs';
import { entryOf } from './entries.mjs';
import { verifyHolo } from './verify.mjs';
import { blake3Of, canonicalBytes } from './util.mjs';

export const CANDIDATES_SPEC = 'prism/registry-candidates/1';
export const BATCH_SPEC = 'prism/registry-batch/1';
const MAX_REJECTED = 5000;

const same = (a, b) => Buffer.from(canonicalBytes(a)).equals(Buffer.from(canonicalBytes(b)));
const holoFile = (address) => `${address.slice('blake3:'.length)}.holo`;
const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Write the candidates the discover job found; returns the file's SHA-256, for the publish job to check. */
export async function writeCandidates(file, candidates) {
  const bytes = canonicalBytes({ spec: CANDIDATES_SPEC, candidates });
  await writeFile(file, bytes);
  return sha256Of(bytes);
}

/** Read the candidates back; with `sha256`, refuse a file whose bytes are not the ones the discover job wrote. */
export async function readCandidates(file, sha256 = null) {
  const bytes = await readFile(file);
  if (sha256 && sha256Of(bytes) !== sha256.toLowerCase()) throw new Error(`${file} is not the candidates file the discover job wrote`);
  const value = JSON.parse(bytes.toString('utf8'));
  if (value?.spec !== CANDIDATES_SPEC || !Array.isArray(value.candidates)) throw new Error(`${file} is not a ${CANDIDATES_SPEC} file`);
  return value.candidates;
}

/** Write a batch from `buildBatch` to a directory: batch.json, and holos/<address>.holo for each holo built this run. */
export async function writeBatch(dir, batch) {
  await mkdir(join(dir, 'holos'), { recursive: true });
  const holos = {};
  for (const entry of batch.entries) {
    const bytes = batch.fresh.get(entry.path);
    if (!bytes) continue;
    holos[entry.path] = holoFile(entry.address);
    await writeFile(join(dir, 'holos', holos[entry.path]), bytes);
  }
  const { fresh, ...rest } = batch;
  await writeFile(join(dir, 'batch.json'), canonicalBytes({ spec: BATCH_SPEC, ...rest, holos }));
  return { entries: batch.entries.length, fresh: Object.keys(holos).length, rejected: batch.rejected.length };
}

/** A batch directory as written by `writeBatch`, unchecked: pass it to `checkBatch` before publishing it. */
export async function readBatch(dir) {
  const batch = JSON.parse(await readFile(join(dir, 'batch.json'), 'utf8'));
  if (batch?.spec !== BATCH_SPEC) throw new Error(`${dir} holds no ${BATCH_SPEC} batch`);
  return { ...batch, dir };
}

const originOk = (origin, candidate) => {
  if (!origin || typeof origin !== 'object') return 'it has no origin';
  const keys = Object.keys(origin).sort().join(',');
  if (origin.kind === 'source') {
    if (!['commit,kind,prismCode', 'commit,dir,kind,prismCode'].includes(keys)) return 'its source origin has unexpected fields';
    if (origin.commit !== candidate.head) return `it names commit ${origin.commit}, but the default branch is at ${candidate.head}`;
    if (origin.prismCode !== PRISM_CODE_VERSION) return `it was built with prism-code ${origin.prismCode}, not ${PRISM_CODE_VERSION}`;
    return null;
  }
  if (origin.kind === 'pages') {
    if (keys !== 'kind,live') return 'its Pages origin has unexpected fields';
    const known = [candidate.pages, ...(candidate.pagesAll ?? [])].filter(Boolean).map((u) => { try { return new URL(u).href; } catch { return null; } });
    if (!known.includes(origin.live)) return `${origin.live} is not a Pages site discovery found for it`;
    return null;
  }
  return `its origin kind ${JSON.stringify(origin.kind)} is unknown`;
};

/**
 * Check a batch from the build job before any of it is published. Every entry must be either
 *   built this run: its holo is in the batch, has the entry's address, verifies, and gives back exactly this entry; or
 *   kept: identical to an entry of the previous index the publisher read itself, for a commit discovery still sees.
 * and must belong to a candidate the discover job found, at the commit (or Pages site) discovery found it at.
 * @param {object} batch  from `readBatch`
 * @param {object[]} candidates  from `readCandidates`, checked by its SHA-256
 * @param {object|null} previous  `previousIndex(mirrors)` as the publisher reads it
 * @returns {Promise<{ at, prismCode, candidates, rejected, entries, fresh }>} a batch `publishBatch` takes
 */
export async function checkBatch(batch, candidates, previous) {
  const refuse = (why) => { throw new Error(`the batch is refused: ${why}`); };
  if (batch.prismCode !== PRISM_CODE_VERSION) refuse(`it was built with prism-code ${batch.prismCode}, the publisher has ${PRISM_CODE_VERSION}`);
  if (!Array.isArray(batch.entries) || !Array.isArray(batch.rejected)) refuse('it has no entries or rejections');
  if ((batch.previous ?? null) !== (previous?.blake3 ?? null)) refuse(`it was built over index ${batch.previous}, the mirrors now serve ${previous?.blake3 ?? 'none'}; run again`);
  const byRepository = new Map(candidates.map((c) => [`https://github.com/${c.fullName}`, c]));
  const before = new Map((previous?.index.apps ?? []).map((app) => [app.path, app]));
  const holos = batch.holos ?? {};
  const fresh = new Map();
  const paths = new Set();
  for (const entry of batch.entries) {
    const name = `${entry?.repository} ${entry?.path}`;
    if (paths.has(entry.path)) refuse(`${name} is listed twice`);
    paths.add(entry.path);
    const candidate = byRepository.get(entry.repository);
    if (!candidate) refuse(`${name}: discovery found no such repository`);
    if ((entry.upstream ?? null) !== (candidate.upstream ? `https://github.com/${candidate.upstream}` : null)) refuse(`${name}: its upstream is not the one forks.json names`);
    const bad = originOk(entry.origin, candidate);
    if (bad) refuse(`${name}: ${bad}`);
    const file = holos[entry.path];
    if (file === undefined) {
      const kept = before.get(entry.path);
      if (!kept || !same(kept, entry)) refuse(`${name}: it is neither built this run nor in the previous index`);
      if (entry.origin.kind !== 'source') refuse(`${name}: only an entry built from source is kept without a rebuild`);
      continue;
    }
    if (!/^blake3:[0-9a-f]{64}$/.test(String(entry.address))) refuse(`${name}: its address is not a BLAKE3 address`);
    if (file !== holoFile(entry.address)) refuse(`${name}: its holo file is not named by its address`);
    const bytes = new Uint8Array(await readFile(join(batch.dir, 'holos', file)));
    if (bytes.length > HOLO_LIMIT) refuse(`${name}: the holo is over the size limit`);
    if (blake3Of(bytes) !== entry.address) refuse(`${name}: its holo's bytes are not its address`);
    let verdict;
    try {
      verdict = await verifyHolo(bytes);
    } catch (error) {
      refuse(`${name}: its holo does not verify: ${error.message}`);
    }
    const again = entryOf(candidate.fullName, verdict, entry.origin, bytes, candidate.upstream ?? null);
    if (!same(again, entry)) refuse(`${name}: the entry is not the one its holo gives`);
    fresh.set(entry.path, bytes);
  }
  // Rejections only go into the signals, never the index: kept to their known fields, and bounded.
  const rejected = batch.rejected.slice(0, MAX_REJECTED).map((r) => ({
    repository: String(r?.repository ?? '').slice(0, 200),
    ...(r?.dir ? { dir: String(r.dir).slice(0, 200) } : {}),
    found: Array.isArray(r?.found) ? r.found.map((f) => String(f).slice(0, 40)).slice(0, 10) : [],
    reason: String(r?.reason ?? '').slice(0, 500),
  }));
  const at = typeof batch.at === 'string' && !Number.isNaN(Date.parse(batch.at)) ? new Date(batch.at).toISOString() : new Date().toISOString();
  return { at, prismCode: PRISM_CODE_VERSION, candidates: candidates.length, rejected, entries: batch.entries, fresh };
}
