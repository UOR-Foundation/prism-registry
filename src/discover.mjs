// Discovery: every public repository that holds a Prism app, found without anything in the app's repository.
//
// A repository made with `npx prism-code@latest init` carries the template's marks: `template.lock` naming
// UOR-Foundation/template, and `prism.project`. GitHub code search finds both. Apps published the older way (a
// Pages site serving app.json and app.holo) are found by scanning the Pages sites of known owners, and anyone can
// opt in at once with the `prism-app` topic. Each candidate is then built or fetched, and verified, before it counts.
import { execFile } from 'node:child_process';
import { fetchWithin, pool, repoOf, say } from './util.mjs';

/** The commit a branch points at, from `git ls-remote`: no API call, no rate limit. */
export function headOf(fullName, branch) {
  return new Promise((done) => {
    execFile('git', ['ls-remote', `https://github.com/${fullName}.git`, `refs/heads/${branch}`], { timeout: 30000, env: { PATH: process.env.PATH ?? '', GIT_TERMINAL_PROMPT: '0', HOME: process.env.HOME ?? '', USERPROFILE: process.env.USERPROFILE ?? '', SystemRoot: process.env.SystemRoot ?? '' } }, (error, stdout) => done(error ? null : (/^[0-9a-f]{40}/.exec(stdout)?.[0] ?? null)));
  });
}

const API = 'https://api.github.com';

export const CODE_QUERIES = [
  '"UOR-Foundation/template" filename:template.lock',
  'filename:prism.project',
  '"[model]" filename:prism.toml',
];
export const TOPIC = 'prism-app';

function client(token) {
  const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'prism-registry' };
  if (token) headers.authorization = `Bearer ${token}`;
  return async (path) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetchWithin(`${API}${path}`, { headers });
      if (response.status === 403 || response.status === 429) {
        const reset = Number(response.headers.get('x-ratelimit-reset') ?? 0) * 1000 - Date.now();
        const wait = Math.min(Math.max(reset, 5000), 60000);
        say(`github rate limit on ${path.split('?')[0]}; waiting ${Math.round(wait / 1000)} s`);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      return response;
    }
    return fetchWithin(`${API}${path}`, { headers });
  };
}

async function searchAll(github, kind, query, limit = 1000) {
  const names = new Set();
  for (let page = 1; page <= 10 && names.size < limit; page++) {
    const response = await github(`/search/${kind}?q=${encodeURIComponent(query)}&per_page=100&page=${page}`);
    if (!response.ok) {
      say(`search ${kind} "${query}" answered ${response.status}${kind === 'code' ? ' (code search needs a token)' : ''}`);
      break;
    }
    const body = await response.json();
    for (const item of body.items ?? []) names.add(kind === 'code' ? item.repository.full_name : item.full_name);
    if ((body.items ?? []).length < 100) break;
  }
  return names;
}

/**
 * An owner's Prism apps, with no token: Pages sites serving app.json (naming the repository) beside app.holo, and
 * repositories carrying the template's marks (prism.project or template.lock), read from raw.githubusercontent.com.
 */
async function ownerApps(github, owner) {
  const pages = new Map();
  const template = new Set();
  const repos = [];
  for (let page = 1; page < 20; page++) {
    const response = await github(`/users/${owner}/repos?per_page=100&page=${page}&type=owner`);
    if (!response.ok) break;
    const batch = await response.json();
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  await pool(repos.filter((r) => !r.archived && !r.private), 8, async (r) => {
    for (const mark of ['prism.project', 'template.lock']) {
      try {
        const raw = await fetchWithin(`https://raw.githubusercontent.com/${r.full_name}/${encodeURIComponent(r.default_branch)}/${mark}`, { method: 'HEAD' }, 15000);
        if (raw.ok) { template.add(r.full_name); break; }
      } catch {}
    }
    if (!r.has_pages) return;
    const site = r.name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? `https://${owner.toLowerCase()}.github.io/` : `https://${owner.toLowerCase()}.github.io/${r.name}/`;
    // The site root, then app/, where many Prism apps keep their page.
    for (const base of [site, new URL('app/', site).href]) {
      try {
        const meta = await (await fetchWithin(new URL('app.json', base), {}, 15000)).json();
        if (repoOf(meta.repository).toLowerCase() !== r.full_name.toLowerCase()) continue;
        const holo = await fetchWithin(new URL('app.holo', base), { method: 'HEAD' }, 15000);
        if (holo.ok) { pages.set(r.full_name, base); break; }
      } catch {}
    }
  });
  return { pages, template };
}

/**
 * Every candidate repository, with what is known about it.
 * @returns {Promise<Array<{ fullName: string, defaultBranch: string, stars: number, pushedAt: string, pages: string|null, found: string[] }>>}
 */
export async function discover({ token = null, owners = [], seeds = [], include = [], exclude = [], only = false } = {}) {
  const github = client(token);
  const found = new Map(); // full name (as GitHub spells it) -> { found: Set, pages }
  const add = (fullName, how, pages = null) => {
    if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) return;
    const key = fullName.toLowerCase();
    const kept = found.get(key) ?? { fullName, found: new Set(), pages: null, pagesChecked: false, pagesAll: new Set() };
    kept.found.add(how);
    // A Pages URL the owner scan checked (app.json naming the repository, beside app.holo) beats a seed's,
    // which may name an old spelling of a renamed repository.
    if (pages && (how === 'pages' || !kept.pagesChecked)) kept.pages = pages;
    if (pages && how === 'pages') kept.pagesChecked = true;
    if (pages) kept.pagesAll.add(pages);
    found.set(key, kept);
  };

  if (only) {
    for (const name of include) add(name, 'listed');
  } else if (token) {
    for (const query of CODE_QUERIES) for (const name of await searchAll(github, 'code', query)) add(name, 'template');
  } else {
    say('no GitHub token: code search is skipped, so only topics, owners and seeds are searched');
  }
  if (!only) {
    for (const name of await searchAll(github, 'repositories', `topic:${TOPIC}`)) add(name, 'topic');
    for (const name of include) add(name, 'listed');
    for (const seed of seeds) {
      const name = repoOf(seed.repository);
      if (name) add(name, 'seed', /^https:\/\//.test(seed.live ?? '') ? seed.live : null);
    }
    const allOwners = new Set([...owners, ...[...found.values()].map((c) => c.fullName.split('/')[0])]);
    for (const owner of allOwners) {
      const { pages, template } = await ownerApps(github, owner);
      for (const name of template) add(name, 'owner');
      for (const [name, live] of pages) add(name, 'pages', live);
    }
  }

  const skip = new Set(exclude.map((e) => e.toLowerCase()));
  const candidates = [];
  await pool([...found.values()].filter((c) => !skip.has(c.fullName.toLowerCase())), 8, async (c) => {
    const response = await github(`/repos/${c.fullName}`);
    if (!response.ok) return;
    const repo = await response.json();
    if (repo.private || repo.archived || repo.disabled) return;
    // The commit the default branch points at, read with git (no API call): an unchanged commit needs no rebuild.
    const head = await headOf(repo.full_name, repo.default_branch);
    candidates.push({ fullName: repo.full_name, defaultBranch: repo.default_branch, head, stars: repo.stargazers_count ?? 0, pushedAt: repo.pushed_at, pages: c.pages, pagesChecked: c.pagesChecked, pagesAll: [...c.pagesAll], found: [...c.found].sort() });
  });
  // A renamed repository answers under its new name: two spellings found, one repository. Merge them.
  const merged = new Map();
  for (const c of candidates) {
    const key = c.fullName.toLowerCase();
    const kept = merged.get(key);
    if (!kept) { merged.set(key, c); continue; }
    kept.found = [...new Set([...kept.found, ...c.found])].sort();
    if (c.pagesChecked && !kept.pagesChecked) { kept.pages = c.pages; kept.pagesChecked = true; } else kept.pages = kept.pages ?? c.pages;
    kept.pagesAll = [...new Set([...kept.pagesAll, ...c.pagesAll])];
  }
  const unique = [...merged.values()].sort((a, b) => a.fullName.toLowerCase().localeCompare(b.fullName.toLowerCase()));
  say(`discovered ${unique.length} candidate repositories`);
  return unique;
}
