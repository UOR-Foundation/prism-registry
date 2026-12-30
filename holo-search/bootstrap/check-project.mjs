import { mkdtempSync, readdirSync, lstatSync, mkdirSync, copyFileSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const excluded = new Set(['.git', '.prism', 'node_modules', 'target']);

// The project owns its writer. Compare its output in a separate copy, never
// overwrite the working tree, and fail closed on links, special files or errors.
export function verifyRegeneration(root) {
  const before = readFileSync(join(root, 'CONFORMANCE.md'));
  const stage = mkdtempSync(join(tmpdir(), 'holo-search-regeneration-'));
  try {
    const copy = (source, destination) => {
      for (const name of readdirSync(source)) {
        if (excluded.has(name)) continue;
        const src = join(source, name);
        const dst = join(destination, name);
        const info = lstatSync(src);
        if (info.isSymbolicLink()) throw new Error('project source contains a symlink: ' + src);
        if (info.isDirectory()) {
          mkdirSync(dst);
          copy(src, dst);
        } else if (info.isFile()) copyFileSync(src, dst);
        else throw new Error('project source is not a regular file: ' + src);
      }
    };
    copy(root, stage);
    // Retain the previous SDK process boundary: only toolchain/cache paths,
    // fixed locale, two Lean threads, bounded runtime and child output.
    const env = { LC_ALL: 'C', LANG: 'C', LEAN_NUM_THREADS: '2' };
    for (const key of ['PATH', 'ELAN_HOME', 'ELAN_TOOLCHAIN', 'RUSTUP_HOME', 'RUSTUP_TOOLCHAIN', 'CARGO_HOME', 'HOME', 'XDG_CACHE_HOME']) {
      if (process.env[key] !== undefined) env[key] = process.env[key];
    }
    const run = spawnSync('timeout', ['--signal=TERM', '--kill-after=5', '120s', 'just', 'model-write'], {
      cwd: stage,
      env,
      timeout: 130000,
      killSignal: 'SIGKILL',
      maxBuffer: 16 * 1024 * 1024,
    });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error('model-write failed: exit ' + run.status);
    if (!before.equals(readFileSync(join(stage, 'CONFORMANCE.md')))) {
      throw new Error('CONFORMANCE.md is stale after isolated regeneration');
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyRegeneration(process.cwd());
  console.log('project conformance regeneration passed');
}
