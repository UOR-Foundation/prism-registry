// Getting an app's holo, two ways.
//
// From source: clone the repository at its default branch and build it with the registry's own pinned prism-code.
// A prism-code build runs only LexLean and Lean's kernel as WebAssembly on the model's files: no install step, no
// script of the repository's, no network. So the repository cannot choose what runs, and the holo is the build of
// that commit, which ties the repository to the fingerprint (a holo's own cargo_repository is self-declared and
// never trusted). The child gets no secret: its environment is only what a build needs.
//
// From Pages: the older way, an app's site serving app.json (naming the repository) beside app.holo.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { bytesWithin, fetchWithin, repoOf } from './util.mjs';

const require = createRequire(import.meta.url);
export const PRISM_CODE_VERSION = require('prism-code/package.json').version;
const PRISM_CODE_BIN = resolve(require.resolve('prism-code/package.json'), '..', 'bin', 'prism-code.mjs');
export const HOLO_LIMIT = 64 * 1024 * 1024;

/** Only what git and a prism-code build need: never a token or a secret of the run. */
function bareEnvironment(home) {
  const env = { PATH: process.env.PATH ?? '', HOME: home, USERPROFILE: home, TMPDIR: home, TMP: home, TEMP: home, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1', NO_COLOR: '1' };
  for (const key of ['SystemRoot', 'SYSTEMROOT', 'ComSpec', 'PATHEXT', 'WINDIR']) if (process.env[key]) env[key] = process.env[key];
  return env;
}

function run(command, args, { cwd, env, timeoutMs }) {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { if (stdout.length < 8e6) stdout += d; });
    child.stderr.on('data', (d) => { if (stderr.length < 2e5) stderr += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); done({ code: -1, stdout, stderr: String(error.message) }); });
    child.on('close', (code) => { clearTimeout(timer); done({ code, stdout, stderr }); });
  });
}

const reportOf = (stdout) => { try { return JSON.parse(stdout.slice(stdout.indexOf('{'))); } catch { return null; } };

/** Folders of a checkout that hold a prism-code project (a prism.toml), the root and up to two levels down. */
async function projectDirs(root) {
  const { readdir } = await import('node:fs/promises');
  const found = [];
  const walk = async (rel, depth) => {
    const here = rel ? join(root, rel) : root;
    if (await stat(join(here, 'prism.toml')).catch(() => null)) found.push(rel);
    if (depth === 2) return;
    for (const entry of await readdir(here, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      await walk(rel ? `${rel}/${entry.name}` : entry.name, depth + 1);
    }
  };
  await walk('', 0);
  return found.sort();
}

/** A project that says `[registry] index = false` in its prism.toml is left out. */
async function optedOut(dir) {
  try {
    const { parseToml } = await import('prism-code');
    return parseToml(await readFile(join(dir, 'prism.toml'), 'utf8'))?.registry?.index === false;
  } catch {
    return false;
  }
}

/**
 * Build every prism-code project on a repository's default branch from source.
 * @returns {Promise<{ commit: string, projects: Array<{ dir: string, bytes?: Uint8Array, error?: string }> }>}
 */
export async function fromSource(candidate, { cloneTimeoutMs = 180e3, buildTimeoutMs = 900e3 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'prism-registry-'));
  const home = join(dir, '.home');
  const checkout = join(dir, 'app');
  try {
    await import('node:fs/promises').then((fs) => fs.mkdir(home, { recursive: true }));
    const env = bareEnvironment(home);
    const url = `https://github.com/${candidate.fullName}.git`;
    const clone = await run('git', ['-c', 'core.longpaths=true', '-c', 'core.autocrlf=false', 'clone', '--quiet', '--depth', '1', '--no-tags', '--branch', candidate.defaultBranch, url, checkout], { cwd: dir, env, timeoutMs: cloneTimeoutMs });
    if (clone.code !== 0) throw new Error(`git clone failed: ${clone.stderr.trim().split('\n').pop()}`);
    const commit = (await run('git', ['rev-parse', 'HEAD'], { cwd: checkout, env, timeoutMs: 30e3 })).stdout.trim();
    const dirs = await projectDirs(checkout);
    if (!dirs.length) throw new Error('no prism.toml in the repository (root or two levels down), so no prism-code project');
    const projects = [];
    for (const rel of dirs) {
      const at = rel ? join(checkout, rel) : checkout;
      if (await optedOut(at)) continue;
      const build = await run(process.execPath, [PRISM_CODE_BIN, 'build', '--json'], { cwd: at, env, timeoutMs: buildTimeoutMs });
      const report = reportOf(build.stdout);
      if (build.code !== 0 || !report?.ok) {
        const first = report?.diagnostics?.[0];
        projects.push({ dir: rel, error: `prism-code ${PRISM_CODE_VERSION} build failed (exit ${build.code})${first ? `: ${first.code} ${first.message}` : ''}`.slice(0, 400) });
        continue;
      }
      const artifact = report.summary?.artifact;
      if (!artifact) { projects.push({ dir: rel, error: 'the build named no artifact' }); continue; }
      const bytes = new Uint8Array(await readFile(join(at, artifact)));
      if (bytes.length > HOLO_LIMIT) { projects.push({ dir: rel, error: `the holo is ${bytes.length} bytes, over the limit` }); continue; }
      projects.push({ dir: rel, bytes });
    }
    if (!projects.length) throw new Error('every prism-code project here opts out with [registry] index = false');
    return { commit, projects };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Fetch an app its repository already publishes on Pages: from each Pages URL known for it, the first that serves one. */
export async function fromPages(candidate) {
  const reasons = [];
  for (const url of [...new Set([candidate.pages, ...(candidate.pagesAll ?? [])].filter(Boolean))]) {
    try {
      const live = new URL(url).href;
      const meta = await (await fetchWithin(new URL('app.json', live), {}, 20e3)).json();
      if (repoOf(meta.repository).toLowerCase() !== candidate.fullName.toLowerCase()) throw new Error(`the live app.json names ${meta.repository || 'no repository'}, not ${candidate.fullName}`);
      if (meta.index === false) throw new Error('the live app.json says "index": false');
      const response = await fetchWithin(new URL('app.holo', live), {}, 120e3);
      if (!response.ok) throw new Error(`app.holo answered ${response.status}`);
      const bytes = await bytesWithin(response, HOLO_LIMIT);
      return { bytes, origin: { kind: 'pages', live }, meta };
    } catch (error) {
      reasons.push(`${url}: ${error.message}`);
    }
  }
  throw new Error(reasons.join('; ') || 'no Pages URL');
}

/**
 * The candidate's apps: every prism-code project built from source, else the app its Pages site serves.
 * Each result is { dir, bytes, origin } or { dir, error }. A source failure falls back to Pages; both reasons are kept.
 */
export async function acquire(candidate) {
  const reasons = [];
  try {
    const { commit, projects } = await fromSource(candidate);
    const origin = (dir) => ({ kind: 'source', commit, prismCode: PRISM_CODE_VERSION, ...(dir ? { dir } : {}) });
    const built = projects.map((p) => (p.bytes ? { dir: p.dir, bytes: p.bytes, origin: origin(p.dir) } : { dir: p.dir, error: `source: ${p.error}` }));
    if (built.some((p) => p.bytes) || !(candidate.pages || candidate.pagesAll?.length)) return built;
    reasons.push(...built.map((p) => p.error));
  } catch (error) {
    reasons.push(`source: ${error.message}`);
  }
  if (candidate.pages || candidate.pagesAll?.length) {
    try {
      const { bytes, origin } = await fromPages(candidate);
      return [{ dir: '', bytes, origin }];
    } catch (error) {
      reasons.push(`pages: ${error.message}`);
    }
  }
  return [{ dir: '', error: reasons.join('; ') }];
}
