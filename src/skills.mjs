// Skills: Q's kept skills that their publisher made public, each one canonical LexLean text named by its BLAKE3.
//
// A publisher is named explicitly (--skills-from owner/name, or PRISM_SKILL_SOURCES); nothing is searched for. Its
// repository holds skills/index.json, the hologram.skills-index/1 document listing labels, and skills/<hex>.lex.tex,
// one text per label. A text is listed only if its BLAKE3 is the label it is listed under and it is a skill module
// (hologram.skill/1). The skills index is its own document, canonical JSON, sorted, with no clock: it is never part
// of the app index or its BLAKE3.
import { blake3Of, canonicalBytes, fetchWithin, bytesWithin, say } from './util.mjs';

export const SKILLS_SPEC = 'prism/skills-index/1';
export const SKILL_TEXT_LIMIT = 16 * 1024;
const INDEX_LIMIT = 256 * 1024;
const LABEL = /^blake3:[0-9a-f]{64}$/;
const decoder = new TextDecoder();

/** The raw bytes of `path` in `repo` at `branch`, from GitHub's raw host. */
export async function rawFetch(repo, branch, path, limit) {
  const response = await fetchWithin(`https://raw.githubusercontent.com/${repo}/${branch}/${path}`);
  if (!response.ok) throw new Error(`${repo}/${path}: ${response.status}`);
  return bytesWithin(response, limit);
}

/** Whether bytes are a skill module as Q writes one: its first line, and its schema definition. */
export function isSkillText(bytes) {
  const text = decoder.decode(bytes);
  return text.startsWith('\\begin{lexlean}{Skill}\n')
    && text.includes('\ndefinition{name: schema, parameters: [], result: String, body: "hologram.skill/1"}\n')
    && text.endsWith('\\end{semanticmodule}\n\\end{lexlean}\n');
}

/**
 * Every listed skill of every source, verified. `sources`: [{ repo: 'owner/name', branch: 'main' }]. Gives
 * { entries: [{ source, address }], texts: Map(address -> bytes), rejected: [{ source, address?, reason }] }.
 */
export async function skillsFrom(sources, { fetchBytes = rawFetch } = {}) {
  const entries = [], texts = new Map(), rejected = [];
  for (const { repo, branch = 'main' } of sources) {
    const source = `https://github.com/${repo}`;
    let labels;
    try {
      const index = JSON.parse(decoder.decode(await fetchBytes(repo, branch, 'skills/index.json', INDEX_LIMIT)));
      if (index?.schema !== 'hologram.skills-index/1' || !Array.isArray(index.skills)) throw new Error('skills/index.json is not a hologram.skills-index/1');
      labels = [...new Set(index.skills)];
    } catch (error) {
      rejected.push({ source, reason: String(error.message).slice(0, 300) });
      continue;
    }
    for (const address of labels) {
      try {
        if (!LABEL.test(address)) throw new Error('not a blake3 label');
        const bytes = await fetchBytes(repo, branch, `skills/${address.slice('blake3:'.length)}.lex.tex`, SKILL_TEXT_LIMIT);
        const actual = blake3Of(bytes);
        if (actual !== address) throw new Error(`its bytes are ${actual}`);
        if (!isSkillText(bytes)) throw new Error('not a hologram.skill/1 module');
        entries.push({ source, address });
        texts.set(address, bytes);
      } catch (error) {
        rejected.push({ source, address, reason: String(error.message).slice(0, 300) });
      }
    }
  }
  if (sources.length) say(`skills: ${entries.length} verified from ${sources.length} source(s), ${rejected.length} rejected`);
  return { entries, texts, rejected };
}

/** The skills index: every verified skill, sorted, as a canonical document. */
export function skillsIndexOf(entries) {
  const skills = [...entries].sort((a, b) => (a.address === b.address ? a.source.localeCompare(b.source) : a.address.localeCompare(b.address)));
  return { spec: SKILLS_SPEC, skills };
}
export const skillsIndexBytes = (index) => canonicalBytes(index);

/** `owner/name` or `owner/name@branch` to a source. */
export function sourceOf(spec) {
  const m = /^([\w.-]+\/[\w.-]+)(?:@([\w./-]+))?$/.exec(String(spec).trim());
  if (!m) throw new Error(`${spec} is not owner/name or owner/name@branch`);
  return { repo: m[1], branch: m[2] ?? 'main' };
}
