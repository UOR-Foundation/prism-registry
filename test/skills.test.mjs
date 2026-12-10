// Q's published skills, from named publishers only: verified by BLAKE3, indexed as their own canonical document, and
// written to a mirror beside the app index. No network: the publisher's files are served from memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blake3Of } from '../src/util.mjs';
import { skillsFrom, skillsIndexOf, skillsIndexBytes, sourceOf, isSkillText } from '../src/skills.mjs';
import { parseMirror, readArtifact, hasBlake3 } from '../src/mirror.mjs';
import { runIndexer, skillPath } from '../src/indexer.mjs';

const enc = new TextEncoder();
// A skill as Q writes one (shell/q-skills.mjs lexleanOf).
const skill = (word) => enc.encode([
  '\\begin{lexlean}{Skill}', '\\useglossary{lexlean.std.bool@1.2.0}', '\\useglossary{lexlean.std.nat@1.2.0}', '\\title{Text application model}', '\\begin{semanticmodule}',
  'inductive{name: Slot, type_parameters: [], parameters: [], constructors: [{name: text, fields: [String]}, {name: num, fields: [Nat]}, {name: flag, fields: [Bool]}, {name: hole, fields: [Nat]}, {name: numHole, fields: [Nat]}]}',
  'inductive{name: Arg, type_parameters: [], parameters: [], constructors: [{name: arg, fields: [String, Slot]}]}',
  'inductive{name: Call, type_parameters: [], parameters: [], constructors: [{name: call, fields: [String, (List Arg)]}]}',
  'definition{name: schema, parameters: [], result: String, body: "hologram.skill/1"}',
  `definition{name: words, parameters: [], result: (List Slot), body: (cons (ctor Slot.text "${word}") (cons (ctor Slot.hole 0) (nil Slot)))}`,
  'definition{name: calls, parameters: [], result: (List Call), body: (cons (ctor Call.call "web.open" (cons (ctor Arg.arg "url" (ctor Slot.hole 0)) (nil Arg))) (nil Call))}',
  'definition{name: madeBy, parameters: [], result: String, body: "person"}', 'definition{name: untrusted, parameters: [], result: Bool, body: false}', 'definition{name: received, parameters: [], result: Bool, body: false}',
  '\\end{semanticmodule}', '\\end{lexlean}', ''].join('\n'));
const docs = skill('docs'), news = skill('news');
const hex = (b) => blake3Of(b).slice('blake3:'.length);
function publisher(files) {
  return async (repo, branch, path) => { const b = files[`${repo}@${branch}:${path}`]; if (!b) throw new Error(`${repo}/${path}: 404`); return b; };
}
const files = {
  'me/skills@main:skills/index.json': enc.encode(JSON.stringify({ schema: 'hologram.skills-index/1', skills: [blake3Of(docs), blake3Of(news), `blake3:${'0'.repeat(64)}`] })),
  [`me/skills@main:skills/${hex(docs)}.lex.tex`]: docs,
  [`me/skills@main:skills/${hex(news)}.lex.tex`]: news,
  // listed under a label its bytes are not
  [`me/skills@main:skills/${'0'.repeat(64)}.lex.tex`]: docs,
  'other/repo@main:skills/index.json': enc.encode(JSON.stringify({ schema: 'something/else', skills: [] })),
};

test('a skill is listed only when its bytes are the label it is listed under and it is a skill module', async () => {
  const got = await skillsFrom([sourceOf('me/skills'), sourceOf('other/repo')], { fetchBytes: publisher(files) });
  assert.deepEqual(got.entries.map((e) => e.address).sort(), [blake3Of(docs), blake3Of(news)].sort());
  assert.equal(got.rejected.length, 2);
  assert.match(got.rejected.find((r) => r.address)?.reason, /its bytes are/);
  assert.match(got.rejected.find((r) => !r.address)?.reason, /not a hologram.skills-index/);
  assert.equal(isSkillText(enc.encode('not a skill')), false);
});

test('the skills index is canonical: the same skills give the same bytes, whatever order they came in', async () => {
  const a = skillsIndexOf([{ source: 'https://github.com/me/skills', address: blake3Of(news) }, { source: 'https://github.com/me/skills', address: blake3Of(docs) }]);
  const b = skillsIndexOf([{ source: 'https://github.com/me/skills', address: blake3Of(docs) }, { source: 'https://github.com/me/skills', address: blake3Of(news) }]);
  assert.equal(blake3Of(skillsIndexBytes(a)), blake3Of(skillsIndexBytes(b)));
  assert.throws(() => sourceOf('not a repo'));
});

test('an index run with named skill sources writes the skills index and each text by its BLAKE3; with none, nothing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'prism-registry-skills-'));
  try {
    const mirror = parseMirror(`dir://${root.replaceAll('\\', '/')}/m`);
    const r = await runIndexer({ mirrors: [mirror], include: [], only: true, skillSources: [sourceOf('me/skills')], fetchSkill: publisher(files) });
    assert.equal(r.skills.index.skills.length, 2);
    const back = await readArtifact(mirror, 'skills');
    assert.equal(back.blake3, r.skills.blake3);
    for (const b of [docs, news]) assert.ok(await hasBlake3(mirror, skillPath('https://github.com/me/skills'), blake3Of(b)));
    const none = await runIndexer({ mirrors: [mirror], include: [], only: true, dryRun: true });
    assert.equal(none.skills, undefined);
  } finally { await rm(root, { recursive: true, force: true }); }
});
