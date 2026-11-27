// The registry's kernel: a Prism app (kernel/, made with `npx prism-code@latest init`) whose LexLean model holds the
// registry's decisions, each with theorems Lean's kernel proves. This file decides nothing. It builds the model with
// the registry's own prism-code (check, prove, build and replay, in one Node process), loads the holo that build
// wrote, and asks it.
//
//   keep <position> <view> <index>   →   keep | drop
//     whether the site goes on serving an earlier index snapshot: its place among the earlier ones (1 is the
//     newest), and 1 where the file is the bytes its name says (the store view by SHA-256, the canonical index by
//     BLAKE3). Proved: an altered snapshot is never kept; no more than eight are; every intact one within that is.
//
//   name <own> <verified> <held>     →   take | pass
//     asked of each app that claims a name <owner>/<repository>, in the index's order: 1 where the app is that
//     repository's own (0 for a fork of it), 1 where every example gives its recorded answer, and what holds the name
//     so far (0 nothing, 1 a fork, 2 the repository's own). The last app answered take is the one the name resolves
//     to. Proved: an unverified app never takes a name; a fork takes one only while nothing holds it; the repository's
//     own app takes it from a fork; nothing takes it from the repository's own.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'prism-code';

const require = createRequire(import.meta.url);
const PRISM_CODE_BIN = resolve(require.resolve('prism-code/package.json'), '..', 'bin', 'prism-code.mjs');
const KERNEL = join(dirname(fileURLToPath(import.meta.url)), '..', 'kernel');
const enc = new TextEncoder();
const dec = new TextDecoder();

// One build and one instance per process: `build` proves every theorem and replays every example before it writes
// the holo, and refuses to write one otherwise, so a kernel that answers is a kernel that was proved here.
let opened = null;
const open = () => (opened ??= new Promise((done, fail) => {
  const child = spawn(process.execPath, [PRISM_CODE_BIN, 'build', '--json'], { cwd: KERNEL, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '';
  let err = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.stderr.on('data', (chunk) => { err += chunk; });
  child.on('error', fail);
  child.on('close', (code) => {
    let report = null;
    try { report = JSON.parse(out); } catch { /* not a report: said below */ }
    if (code !== 0 || !report?.ok || typeof report.summary?.artifact !== 'string') {
      fail(new Error(`the registry's kernel did not build (exit ${code}): ${report?.diagnostics?.map((d) => `${d.code} ${d.message}`).join('; ') || err.trim() || out.trim()}`));
      return;
    }
    load(join(KERNEL, report.summary.artifact)).then((app) => done({ app, address: report.summary.address }), fail);
  });
}).catch((error) => { opened = null; throw error; }));

const six = (n) => String(n).padStart(6, '0');

/** The kernel's answer to one request, as text. */
export async function ask(request) {
  const { app } = await open();
  return dec.decode(await app.dispatch(enc.encode(request)));
}

/** The BLAKE3 address of the kernel that answers, for a report. */
export const kernelAddress = async () => (await open()).address;

/** Whether the site keeps an earlier snapshot: `position` among the earlier ones (1 is the newest), and whether each file is its name's bytes. */
export async function keepsSnapshot({ position, view, index }) {
  const answer = await ask(`keep ${six(position)} ${six(view ? 1 : 0)} ${six(index ? 1 : 0)}`);
  if (answer !== 'keep' && answer !== 'drop') throw new Error(`the registry's kernel answered ${JSON.stringify(answer)} to keep ${position}`);
  return answer === 'keep';
}

/** Whether an app takes a name: `own` where it is the named repository's own, `verified` where its examples all pass, `held` what holds the name so far (0, 1 or 2). */
export async function takesName({ own, verified, held }) {
  const answer = await ask(`name ${six(own ? 1 : 0)} ${six(verified ? 1 : 0)} ${six(held)}`);
  if (answer !== 'take' && answer !== 'pass') throw new Error(`the registry's kernel answered ${JSON.stringify(answer)} to name ${own} ${verified} ${held}`);
  return answer === 'take';
}
