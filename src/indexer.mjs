// One indexer run: discover, build or fetch, verify, publish to every mirror, write the index and the signals.
//
// It is incremental: an app whose default branch has not moved since the last index (same commit, same
// prism-code) keeps its entry without a rebuild. It is self-healing: a mirror missing an app's holo gets it from any
// mirror that has it, checked by its BLAKE3 before it is written. And it is safe to run anywhere, by anyone: what it
// writes is decided by the apps' bytes, so independent runs converge on the same index BLAKE3.
import { discover, headOf } from './discover.mjs';
import { acquire, PRISM_CODE_VERSION } from './acquire.mjs';
import { verifyHolo } from './verify.mjs';
import { appPath, entryOf, indexBytes, indexOf, signalsOf } from './entries.mjs';
import { artifactOf, hasBlake3, hasHolo, holoAt, INDEX_TYPE, publishArtifact, pushHolo, putBlake3, readArtifact, SIGNALS_TYPE } from './mirror.mjs';
import { pool, say } from './util.mjs';
import { skillsFrom, skillsIndexOf, skillsIndexBytes } from './skills.mjs';
const SKILLS_TYPE = 'application/vnd.uor.prism.skills.v1+json';

/** The latest index any mirror holds, checked by its BLAKE3; null when none has one. */
export async function previousIndex(mirrors) {
  for (const mirror of mirrors) {
    try {
      const { bytes, blake3 } = await readArtifact(mirror, 'index');
      const index = JSON.parse(new TextDecoder().decode(bytes));
      if (Array.isArray(index.apps)) return { index, blake3, from: mirror.spec };
    } catch {}
  }
  return null;
}

/** The holo's bytes from whichever mirror has them, checked against the entry's BLAKE3 address. */
async function holoFromMirrors(mirrors, entry) {
  for (const mirror of mirrors) {
    const bytes = await holoAt(mirror, entry.path, entry.address);
    if (bytes) return bytes;
  }
  return null;
}

/**
 * The candidates a run builds: every repository discovery finds, then every fork (forks.json) at its pinned branch.
 * Needs only the GitHub token, for code search; builds nothing.
 */
export async function discoverCandidates({ token = null, owners = [], seeds = [], include = [], exclude = [], forks = [], only = false }) {
  // A fork (forks.json) is built from its pinned branch, never found by search, and stands in for its upstream.
  const candidates = await discover({ token, owners, seeds, include, exclude: [...exclude, ...forks.map((f) => f.fork)], only });
  for (const f of forks) candidates.push({ fullName: f.fork, defaultBranch: f.branch, head: await headOf(f.fork, f.branch), stars: 0, pages: null, pagesAll: [], found: ['fork'], upstream: f.upstream });
  return candidates;
}

/**
 * Build or fetch every candidate and verify it: a batch of entries, with the holo bytes built or fetched this run.
 * It holds no secret and writes nothing to a mirror; it only reads the previous index, so an unchanged app keeps its
 * entry with no rebuild. Run it where the app builds cannot reach a publishing token.
 * @param {object} config
 * @param {object[]} config.mirrors  parsed mirrors, read only: the first that serves an index is the previous one
 * @param {object[]} config.candidates  from `discoverCandidates`
 * @param {number} [config.builds]  builds at once
 */
export async function buildBatch({ mirrors, candidates, builds = 2 }) {
  const at = new Date().toISOString();
  const previous = await previousIndex(mirrors);
  say(previous ? `previous index ${previous.blake3} from ${previous.from}, ${previous.index.apps.length} apps` : 'no previous index: a first run');
  const before = new Map();
  for (const app of previous?.index.apps ?? []) {
    const key = app.repository.toLowerCase();
    before.set(key, [...(before.get(key) ?? []), app]);
  }

  const entries = [];
  const fresh = new Map(); // entry path -> holo bytes built or fetched in this run
  const rejected = [];
  await pool(candidates, builds, async (candidate) => {
    // Built from this very commit with this very prism-code: the earlier entries stand, with no rebuild.
    const kept = before.get(`https://github.com/${candidate.fullName}`.toLowerCase()) ?? [];
    if (kept.length && kept.every((app) => app.origin.kind === 'source' && app.origin.commit === candidate.head && app.origin.prismCode === PRISM_CODE_VERSION)) {
      entries.push(...kept);
      return;
    }
    const reject = (dir, reason) => {
      rejected.push({ repository: `https://github.com/${candidate.fullName}`, ...(dir ? { dir } : {}), found: candidate.found, reason: String(reason).slice(0, 500) });
      say(`rejected ${candidate.fullName}${dir ? `/${dir}` : ''}: ${String(reason).slice(0, 200)}`);
    };
    let results;
    try {
      results = await acquire(candidate);
    } catch (error) {
      reject('', error.message);
      return;
    }
    for (const result of results) {
      if (result.error) { reject(result.dir, result.error); continue; }
      try {
        const verdict = await verifyHolo(result.bytes);
        const entry = entryOf(candidate.fullName, verdict, result.origin, result.bytes, candidate.upstream ?? null);
        entries.push(entry);
        fresh.set(entry.path, result.bytes);
        say(`verified ${candidate.fullName}${result.dir ? `/${result.dir}` : ''}: ${verdict.name}, ${verdict.examples.passed}/${verdict.examples.total} examples, ${verdict.address} (${result.origin.kind})`);
      } catch (error) {
        reject(result.dir, error.message);
      }
    }
  });

  // A fork stands in for its upstream until the upstream builds the app from its own source: then the upstream's entry
  // replaces the fork's. Until then the fork's entry replaces whatever the upstream's Pages site serves, which is what
  // the fork exists to change.
  const built = new Set(entries.filter((e) => !e.upstream && e.origin.kind === 'source').map((e) => e.repository.toLowerCase()));
  const standing = new Set(entries.filter((e) => e.upstream && !built.has(e.upstream.toLowerCase())).map((e) => e.upstream.toLowerCase()));
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const drop = e.upstream ? built.has(e.upstream.toLowerCase()) : standing.has(e.repository.toLowerCase());
    if (!drop) continue;
    say(e.upstream ? `dropped ${e.repository}: its upstream ${e.upstream} builds the app itself` : `dropped ${e.repository}'s Pages holo: the fork that stands in for it is listed`);
    fresh.delete(e.path);
    entries.splice(i, 1);
  }
  return { at, prismCode: PRISM_CODE_VERSION, previous: previous?.blake3 ?? null, candidates: candidates.length, rejected, entries, fresh };
}

/**
 * Write a batch's index to every mirror: each app's holo (from the batch, else healed from another mirror), then the
 * index and the signals. A batch from another process is checked first (`checkBatch` in batch.mjs).
 * @param {object} config
 * @param {object[]} config.mirrors  parsed mirrors, written in order
 * @param {object} config.batch  from `buildBatch`, or a checked batch read back with `readBatch`
 * @param {object} [config.stars]  repository (lower case owner/name) -> stars, for the signals
 * @param {boolean} [config.dryRun]  make the index, write nothing
 */
export async function publishBatch({ mirrors, batch, stars = {}, dryRun = false, skillSources = [], fetchSkill = undefined }) {
  const { entries, fresh, rejected } = batch;
  const index = indexOf(entries, batch.prismCode);
  const artifact = await artifactOf(indexBytes(index), INDEX_TYPE, 'Prism app index');
  say(`index ${artifact.blake3}: ${index.apps.length} apps, ${rejected.length} rejected, ${fresh.size} built or fetched this run`);
  // Skills, from their named publishers only: a document of their own, never part of the app index.
  const skills = skillSources.length ? await skillsFrom(skillSources, fetchSkill ? { fetchBytes: fetchSkill } : {}) : null;
  const skillsIndex = skills ? skillsIndexOf(skills.entries) : null;
  const skillsArtifact = skills ? await artifactOf(skillsIndexBytes(skillsIndex), SKILLS_TYPE, 'Prism skills index') : null;
  if (skillsArtifact) say(`skills index ${skillsArtifact.blake3}: ${skillsIndex.skills.length} skills, ${skills.rejected.length} rejected`);
  const withSkills = (result) => ({ ...result, ...(skills ? { skills: { index: skillsIndex, blake3: skillsArtifact.blake3, rejected: skills.rejected } } : {}) });
  if (dryRun) return withSkills({ index, blake3: artifact.blake3, rejected, mirrors: [] });

  const report = [];
  for (const mirror of mirrors) {
    const row = { spec: mirror.spec, ok: true, pushed: 0, healed: 0, error: null };
    try {
      for (const entry of index.apps) {
        const present = await hasHolo(mirror, entry.path, entry.address);
        if (present && (await hasBlake3(mirror, entry.path, entry.address))) continue;
        // From this run, else from another mirror, else (for a missing BLAKE3 copy) from this mirror's own tag.
        const bytes = fresh.get(entry.path) ?? (await holoFromMirrors([...mirrors.filter((m) => m !== mirror), mirror], entry));
        if (!bytes) throw new Error(`no mirror holds ${entry.path} ${entry.address}`);
        if (present) {
          await putBlake3(mirror, entry.path, bytes, entry.address);
          row.healed++;
          continue;
        }
        await pushHolo(mirror, entry.path, bytes, entry.address);
        if (fresh.has(entry.path)) row.pushed++;
        else row.healed++;
      }
      await publishArtifact(mirror, 'index', artifact);
      if (skillsArtifact) {
        for (const e of skillsIndex.skills) if (!(await hasBlake3(mirror, skillPath(e.source), e.address))) await putBlake3(mirror, skillPath(e.source), skills.texts.get(e.address), e.address);
        await publishArtifact(mirror, 'skills', skillsArtifact);
      }
    } catch (error) {
      row.ok = false;
      row.error = String(error.message).slice(0, 300);
    }
    report.push(row);
    say(`mirror ${mirror.spec}: ${row.ok ? `ok, ${row.pushed} pushed, ${row.healed} healed` : `failed: ${row.error}`}`);
  }
  const signals = signalsOf({ index: artifact.blake3, at: batch.at, prismCode: batch.prismCode, candidates: batch.candidates, stars, rejected: [...rejected].sort((a, b) => a.repository.localeCompare(b.repository)), mirrors: report });
  const signalsArtifact = await artifactOf(new TextEncoder().encode(JSON.stringify(signals)), SIGNALS_TYPE, 'Prism registry signals');
  for (const mirror of mirrors.filter((m, i) => report[i].ok)) {
    try { await publishArtifact(mirror, 'signals', signalsArtifact); } catch (error) { say(`signals on ${mirror.spec} failed: ${error.message}`); }
  }
  if (!report.some((row) => row.ok)) throw new Error('no mirror took the index');
  return withSkills({ index, blake3: artifact.blake3, rejected, mirrors: report });
}

/** Repository (lower case owner/name) -> stars, from the candidates. */
export const starsOf = (candidates) => Object.fromEntries(candidates.map((c) => [c.fullName.toLowerCase(), c.stars]));

/**
 * One indexer run in one process: discover, build or fetch, verify, publish. Convenient for a trusted machine and the
 * tests; the scheduled workflow runs the three steps in separate jobs so no app build shares a runner with a token.
 * @param {object} config
 * @param {object[]} config.mirrors  parsed mirrors (`parseMirror`), written in order; the first that answers is read
 * @param {string|null} config.token  a GitHub token, for code search and rate limits; never given to a build
 * @param {string[]} [config.owners]  owners whose Pages sites are scanned
 * @param {object[]} [config.seeds]  { repository, live } entries to carry over (the previous registry's index)
 * @param {string[]} [config.include]  repositories always considered
 * @param {string[]} [config.exclude]  repositories never listed
 * @param {boolean} [config.dryRun]  build and verify, write nothing
 * @param {number} [config.builds]  builds at once
 */
export async function runIndexer({ mirrors, token = null, owners = [], seeds = [], include = [], exclude = [], forks = [], only = false, dryRun = false, builds = 2, skillSources = [], fetchSkill = undefined }) {
  const candidates = await discoverCandidates({ token, owners, seeds, include, exclude, forks, only });
  const batch = await buildBatch({ mirrors, candidates, builds });
  return publishBatch({ mirrors, batch, stars: starsOf(candidates), dryRun, skillSources, fetchSkill });
}

export { appPath };
/** Where a publisher's skill texts live on a mirror, by their BLAKE3. */
export const skillPath = (source) => `skills/${source.replace('https://github.com/', '').toLowerCase()}`;
