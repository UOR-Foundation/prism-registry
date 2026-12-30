#!/usr/bin/env node
// prism-registry: index every Prism app into kappa (and any OCI mirror), and read it back without trusting a mirror.
//
//   prism-registry index [--mirror <spec>]... [--include owner/name]... [--owner <owner>]... [--only] [--dry-run] [--no-seeds]
//                        [--skills-from owner/name[@branch]]...   Q's published skills, from these publishers only
//                        --only indexes just the --include repositories, with no search
//   prism-registry read  [--mirror <spec>]... [--store] [--out <file>]
//   prism-registry site  [--mirror <spec>]... --out <dir> --base <https url>   a static mirror for GitHub Pages
//   prism-registry check <owner/name>      build it from source and verify, as the registry would
//
// The Prism App Store (store/), laid out on the same Pages site by the workflow's store job (src/store.mjs):
//   prism-registry store-carry --out <dir> --site <url> --index <sha256> --source <tree>
//                        carries the published store when its index and source are this run's; exit 3 when not
//   prism-registry store-covers --site <url> --dir <dir>   restores the covers the published store carries
//   prism-registry store-site --out <dir> --site <url> --build <report.json> --index <sha256> --source <tree>
//                        [--from <dir>] [--covers <dir>] [--carry <url>]...   lays out a store the job has built
//   prism-registry pages-check <dir>       checks the whole Pages artifact before it is deployed
//   prism-registry store-legacy --out <dir> --site <new url> --carry <old url>
//                        the old store address's last site: a redirect to the new one, and every holo it served
//
// The same index run in three steps, for three jobs that do not share a runner (the scheduled workflow):
//   prism-registry discover [--include ...] [--owner ...] [--only] [--no-seeds] --out candidates.json
//                        finds the candidates; prints the file's SHA-256. Needs only the GitHub token.
//   prism-registry build --candidates candidates.json --emit <dir> [--builds n]
//                        builds and verifies; reads the mirrors, writes none; refuses to run beside a token
//   prism-registry publish --candidates candidates.json --sha256 <hex> --from <dir>
//                        checks the batch (src/batch.mjs) and writes every mirror; runs no build
//
// Mirrors also come from PRISM_MIRRORS (comma separated). Static bearer tokens for kappa nodes come from
// PRISM_MIRROR_TOKENS, a JSON object of host to token. GITHUB_TOKEN (or PRISM_DISCOVERY_TOKEN, for code search)
// is used for GitHub's API only and is never given to a build.
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { parseMirror } from '../src/mirror.mjs';
import { buildBatch, discoverCandidates, previousIndex, publishBatch, runIndexer, starsOf } from '../src/indexer.mjs';
import { checkBatch, readBatch, readCandidates, writeBatch, writeCandidates } from '../src/batch.mjs';
import { readRegistry, storeView } from '../src/reader.mjs';
import { writeSite } from '../src/site.mjs';
import { carryStore, checkPages, earlierHolos, layOutLegacy, layOutStore, restoreCovers } from '../src/store.mjs';
import { fromSource } from '../src/acquire.mjs';
import { verifyHolo } from '../src/verify.mjs';
import { fetchWithin } from '../src/util.mjs';
import { sourceOf } from '../src/skills.mjs';

const SEED_INDEX = 'https://registry.uor.foundation/index/current.json';
const DEFAULT_OWNERS = ['UOR-Foundation', 'afflom', 'Hologram-Technologies'];

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    mirror: { type: 'string', multiple: true },
    include: { type: 'string', multiple: true },
    exclude: { type: 'string', multiple: true },
    owner: { type: 'string', multiple: true },
    'dry-run': { type: 'boolean' },
    only: { type: 'boolean' },
    'no-seeds': { type: 'boolean' },
    store: { type: 'boolean' },
    out: { type: 'string' },
    builds: { type: 'string' },
    base: { type: 'string' },
    'skills-from': { type: 'string', multiple: true },
    candidates: { type: 'string' },
    sha256: { type: 'string' },
    emit: { type: 'string' },
    from: { type: 'string' },
    site: { type: 'string' },
    index: { type: 'string' },
    source: { type: 'string' },
    build: { type: 'string' },
    covers: { type: 'string' },
    dir: { type: 'string' },
    carry: { type: 'string', multiple: true },
  },
});
const [command, target] = positionals;
const tokens = process.env.PRISM_MIRROR_TOKENS ? JSON.parse(process.env.PRISM_MIRROR_TOKENS) : {};
const specs = [...(values.mirror ?? []), ...(process.env.PRISM_MIRRORS ?? '').split(',').map((s) => s.trim()).filter(Boolean)];
const mirrors = specs.map((spec) => parseMirror(spec, tokens));
const githubToken = process.env.PRISM_DISCOVERY_TOKEN || process.env.GITHUB_TOKEN || null;

/** The previous registry's apps, carried over as candidates (each is still built or fetched and verified). */
async function seeds() {
  try {
    const pointer = await (await fetchWithin(SEED_INDEX, {}, 15000)).json();
    const index = await (await fetchWithin(new URL(pointer.path ?? `${pointer.sha256}.json`, SEED_INDEX), {}, 15000)).json();
    return [...(index.apps ?? []), ...(index.rejected ?? [])].map((a) => ({ repository: a.repository, live: a.live }));
  } catch {
    return [];
  }
}

/** Where forks.json says a fork stands in for its upstream; none with --only, which builds exactly what is named. */
const forks = async () => (values.only ? [] : JSON.parse(await readFile(new URL('../forks.json', import.meta.url), 'utf8')).forks);

/** Variables that carry a token, which no process that runs app builds may hold. */
const SECRET_VARIABLES = ['PRISM_MIRROR_TOKENS', 'PRISM_DISCOVERY_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN', 'GHCR_TOKEN', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN'];

const out = async (value) => {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  if (values.out) await writeFile(values.out, text);
  else process.stdout.write(text);
};

if (command === 'index') {
  if (!mirrors.length && !values['dry-run']) throw new Error('name at least one --mirror (or PRISM_MIRRORS), or pass --dry-run');
  const result = await runIndexer({
    mirrors,
    token: githubToken,
    owners: values.owner ?? DEFAULT_OWNERS,
    seeds: values['no-seeds'] ? [] : await seeds(),
    include: values.include ?? [],
    exclude: values.exclude ?? [],
    // --only builds exactly the repositories named, so no fork stands in.
    forks: await forks(),
    only: values.only ?? false,
    dryRun: values['dry-run'] ?? false,
    builds: Number(values.builds ?? 2),
    skillSources: [...(values['skills-from'] ?? []), ...(process.env.PRISM_SKILL_SOURCES ?? '').split(',').map((x) => x.trim()).filter(Boolean)].map(sourceOf),
  });
  await out({ index: result.blake3, apps: result.index.apps.length, rejected: result.rejected.length, mirrors: result.mirrors, ...(result.skills ? { skills: result.skills.blake3, skillsListed: result.skills.index.skills.length, skillsRejected: result.skills.rejected.length } : {}) });
} else if (command === 'discover') {
  if (!values.out) throw new Error('discover needs --out');
  const candidates = await discoverCandidates({
    token: githubToken,
    owners: values.owner ?? DEFAULT_OWNERS,
    seeds: values['no-seeds'] ? [] : await seeds(),
    include: values.include ?? [],
    exclude: values.exclude ?? [],
    forks: await forks(),
    only: values.only ?? false,
  });
  const sha256 = await writeCandidates(values.out, candidates);
  process.stdout.write(`${JSON.stringify({ candidates: candidates.length, sha256 }, null, 2)}\n`);
} else if (command === 'build') {
  if (!values.candidates || !values.emit) throw new Error('build needs --candidates and --emit');
  const holding = SECRET_VARIABLES.filter((name) => process.env[name]);
  if (holding.length) throw new Error(`build runs app builds, so it refuses to run with ${holding.join(', ')} set`);
  // Read only, and with no token: the build job needs the previous index, never a write.
  const readOnly = specs.map((spec) => parseMirror(spec, {}));
  const batch = await buildBatch({ mirrors: readOnly, candidates: await readCandidates(values.candidates), builds: Number(values.builds ?? 2) });
  await out({ ...(await writeBatch(values.emit, batch)), previous: batch.previous });
} else if (command === 'publish') {
  if (!values.candidates || !values.sha256 || !values.from) throw new Error('publish needs --candidates, --sha256 and --from');
  if (!mirrors.length) throw new Error('name at least one --mirror (or PRISM_MIRRORS)');
  const candidates = await readCandidates(values.candidates, values.sha256);
  const batch = await checkBatch(await readBatch(values.from), candidates, await previousIndex(mirrors));
  const result = await publishBatch({ mirrors, batch, stars: starsOf(candidates) });
  await out({ index: result.blake3, apps: result.index.apps.length, rejected: result.rejected.length, mirrors: result.mirrors });
} else if (command === 'read') {
  if (!mirrors.length) throw new Error('name at least one --mirror (or PRISM_MIRRORS)');
  const read = await readRegistry(mirrors);
  await out(values.store ? storeView(read, mirrors) : { blake3: read.blake3, agreement: read.agreement, index: read.index, signals: read.signals });
} else if (command === 'site') {
  if (!mirrors.length || !values.out || !values.base) throw new Error('site needs --mirror, --out and --base');
  const pointer = await writeSite(await readRegistry(mirrors), mirrors, { out: values.out, base: values.base });
  process.stdout.write(`${JSON.stringify(pointer, null, 2)}
`);
} else if (command === 'check') {
  if (!/^[\w.-]+\/[\w.-]+$/.test(target ?? '')) throw new Error('name a repository as owner/name');
  const response = await fetchWithin(`https://api.github.com/repos/${target}`, { headers: githubToken ? { authorization: `Bearer ${githubToken}` } : {} });
  if (!response.ok) throw new Error(`${target} answered ${response.status}`);
  const repo = await response.json();
  const { bytes, origin } = await fromSource({ fullName: repo.full_name, defaultBranch: repo.default_branch });
  const verdict = await verifyHolo(bytes);
  await out({ repository: repo.html_url, ...verdict, origin });
} else if (command === 'store-carry') {
  if (!values.out || !values.site || !values.index || !values.source) throw new Error('store-carry needs --out, --site, --index and --source');
  const carried = await carryStore({ out: values.out, siteUrl: values.site, index: values.index, source: values.source });
  process.stdout.write(`${JSON.stringify({ carried })}\n`);
  if (!carried) process.exitCode = 3;
} else if (command === 'store-covers') {
  if (!values.site || !values.dir) throw new Error('store-covers needs --site and --dir');
  process.stdout.write(`${JSON.stringify({ restored: await restoreCovers({ siteUrl: values.site, dir: values.dir }) })}\n`);
} else if (command === 'store-site') {
  if (!values.out || !values.site || !values.build || !values.index || !values.source) throw new Error('store-site needs --out, --site, --build, --index and --source');
  const { summary } = JSON.parse(await readFile(values.build, 'utf8'));
  const earlier = await earlierHolos([values.site, ...(values.carry ?? [])]);
  const laid = await layOutStore({ out: values.out, site: values.from ?? 'store/app/.prism/site', address: summary?.address, index: values.index, source: values.source, siteUrl: values.site, earlier, covers: values.covers ?? null });
  process.stdout.write(`${JSON.stringify(laid, null, 2)}\n`);
} else if (command === 'store-legacy') {
  if (!values.out || !values.site || values.carry?.length !== 1) throw new Error('store-legacy needs --out, --site and one --carry');
  process.stdout.write(`${JSON.stringify({ kept: await layOutLegacy({ out: values.out, to: values.site, legacy: values.carry[0] }) }, null, 2)}\n`);
} else if (command === 'pages-check') {
  if (!target) throw new Error('name the Pages artifact folder');
  process.stdout.write(`${JSON.stringify(await checkPages(target), null, 2)}\n`);
} else {
  console.error('usage: prism-registry index|discover|build|publish|read|site|check|store-carry|store-covers|store-site|store-legacy|pages-check  (see the top of bin/prism-registry.mjs)');
  process.exit(64);
}
