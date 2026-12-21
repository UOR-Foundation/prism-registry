// Writes app/view/catalog.js from the Prism registry's index.
//
// A View has no network wherever it runs, so the store cannot read the index
// itself. This reads it here, the way <prism-frame> does: the pointer, then
// the snapshot it names, used only if its SHA-256 is the one named. Each app's
// icon is carried as a data: URL so the View needs nothing from
// outside. The catalog is data only; which apps are listed, and in what order,
// is the model's answer (app/src/Contract.lex.tex), asked by app/view/app.js.
//
// Usage: node tools/catalog.mjs            write app/view/catalog.js
//        node tools/catalog.mjs --check    exit 1 when the index has changed
//        node tools/catalog.mjs --pointer <file>
//                                          read the index from a registry site written on this machine (the
//                                          registry's store job passes the site its publish job has just written),
//                                          not from the published registry; the snapshot is checked the same way
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { captureCovers, coverKey } from "./covers.mjs";

// The Prism registry (UOR-Foundation/prism-registry): every app made with `npx prism-code@latest init`, found on
// GitHub, rebuilt from source, verified and addressed by BLAKE3. Its index pointer has the shape this file reads.
const POINTER = "https://uor-foundation.github.io/prism-registry/index/current.json";
const OUT = new URL("../app/view/catalog.js", import.meta.url);
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const ICON_MAXIMUM = 64 * 1024;
// The store's one line for each app (taglines.json), by its repository in lower case.
const TAGLINES = JSON.parse(await readFile(new URL("./taglines.json", import.meta.url), "utf8"));
// Apps the store does not list (withheld.json), by repository in lower case, each with its reason.
const WITHHELD = JSON.parse(await readFile(new URL("./withheld.json", import.meta.url), "utf8"));
// Each app's category (categories.json), by repository in lower case; an app with none gets one read from its words.
const CATEGORY = JSON.parse(await readFile(new URL("./categories.json", import.meta.url), "utf8"));
// Playable games shown without verification, because they publish no holo yet (external.json).
const EXTERNAL = JSON.parse(await readFile(new URL("./external.json", import.meta.url), "utf8")).games;
const https = (u) => typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u);
const nat = (n) => (Number.isInteger(n) && n >= 0 && n <= 999999 ? n : null);
const text = (s, max) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");

async function image(url, maximum) {
  if (!https(url)) return null;
  try {
    const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
    const type = (response.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!response.ok || !IMAGE_TYPES.has(type)) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length <= maximum ? `data:${type};base64,${bytes.toString("base64")}` : null;
  } catch {
    return null;
  }
}

const TEMPLATE_ICON = /\/icons\/icon-192\.png$/;
const first = (s) => String(s).split(/(?<=\.)\s/)[0];

// The index names no category, so the catalog reads one from the app's own name and first sentence: the first rule
// whose words appear. It is presentation, said as such in the README; which apps are listed, and their order, stay
// the model's answers.
const CATEGORIES = [
  ["Games", /\b(chess|game|games|fps|shooter|puzzle|play)\b/],
  ["Finance", /\b(payment|payments|tax|taxpayer|income|card|luhn|invoice|bank|money|budget)\b/],
  ["Health & Fitness", /\b(marathon|runner|training|fitness|health|workout)\b/],
  ["Events", /\b(rsvp|event|events|seat|waitlist|ticket)\b/],
  ["Commerce", /\b(ship|ships|shipping|order|delivery|express)\b/],
  ["Developer Tools", /\b(template|repository|engineers|operators|platform|digest|contract)\b/],
  ["Security", /\b(oversight|verifiable|hash|seal|sealed|scroll|audit|sign-off)\b/],
  ["Community", /\b(community|governance|foundation|vote|members)\b/],
];
function categoryOf(app) {
  const said = `${app.name} ${first(app.purpose)}`.toLowerCase();
  return CATEGORIES.find(([, words]) => words.test(said))?.[0] ?? "Utilities";
}

// An app without its own icon gets a mark of its own: a line glyph read from its name and first sentence (the
// holospace frame's suggestion marks, with a few more), else its initials, on a tile whose hue is its fingerprint's.
// No two apps share a glyph within 40 degrees of hue: the later one turns by the golden angle, 137.5 degrees.
const GLYPHS = [
  [/chess|pawn|knight|checkmate/, '<circle cx="12" cy="6.25" r="2.5"/><path d="M9.25 10.25h5.5M10.4 10.25c0 3.1-1.2 5.1-2.4 6.75h8c-1.2-1.65-2.4-3.65-2.4-6.75M6.5 20.25h11M7.25 17h9.5"/>'],
  [/marathon|runner|training|fitness|race/, '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>'],
  [/\bship|deliver|parcel|\border/, '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="m3.5 7.5 8.5 4 8.5-4M12 11.5v9M7.75 5.5l8.5 4"/>'],
  [/rsvp|seat|ticket|event|waitlist/, '<path d="M4 7.5a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4z"/><path d="M14 6v12" stroke-dasharray="1.5 2"/>'],
  [/\b(tax|taxpayer|income|budget|finance|ledger|invoice|money|price|cost)\b/, '<path d="M4 20h16M7 16.5v-4.5M12 16.5V7.5M17 16.5V10"/>'],
  [/luhn|card|payment|iban|bank/, '<rect x="3" y="5.75" width="18" height="12.5" rx="2.25"/><path d="M3 10h18M6.75 14.5h3.5"/>'],
  [/leap|calendar|\b(date|day|week|month|schedule)\b/, '<rect x="4" y="5" width="16" height="15" rx="2.25"/><path d="M4 9.75h16M8.25 3v4M15.75 3v4M8.25 13.75h.01M12 13.75h.01M15.75 13.75h.01M8.25 17h.01M12 17h.01"/>'],
  [/communit|govern|vote|\bdao\b|poll|member|people/, '<circle cx="9" cy="8.25" r="3"/><path d="M3.5 19.25c.55-3 2.75-4.75 5.5-4.75s4.95 1.75 5.5 4.75"/><circle cx="16.75" cy="9.25" r="2.25"/><path d="M16.25 14.25c2.25.15 3.85 1.6 4.4 4.25"/>'],
  [/platform|engineer|operator|infra|server/, '<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/><path d="M7.5 7h.01M7.5 17h.01"/>'],
  [/legal|\blaw\b|contract|court|justice|policy/, '<path d="M12 4v16M8 20h8M5.5 7h13M5.5 7 3 13.5a2.75 2.75 0 0 0 5 0zM18.5 7 16 13.5a2.75 2.75 0 0 0 5 0z"/>'],
  [/scroll|seal|mage|hash|crypt|cipher|password|\bkey\b|lock|vault/, '<rect x="5" y="10.5" width="14" height="10" rx="2.25"/><path d="M8.25 10.5V8a3.75 3.75 0 0 1 7.5 0v2.5M12 14.5v2"/>'],
  [/oversight|verif|proof|trust|secur|auth|sign|guard/, '<path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.55 7 9 4.1-1.45 7-4.8 7-9V6z"/><path d="m9.25 12 2 2 3.75-3.75"/>'],
  [/fps|shooter|game|play|puzzle|sudoku|dice/, '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01"/>'],
  [/check|todo|task|list|valid/, '<path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10"/><path d="m3.75 6.5 1.25 1.25 2.25-2.5M3.75 12l1.25 1.25 2.25-2.5M3.75 17.5 5 18.75l2.25-2.5"/>'],
];
function markAll(apps) {
  const taken = [];
  for (const app of apps) {
    if (app.icon) continue;
    const said = `${app.name} ${first(app.purpose)}`.toLowerCase();
    const i = GLYPHS.findIndex(([words]) => words.test(said));
    const words = app.name.match(/\p{L}+/gu) ?? ["?"];
    const letters = (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase().replace(/[<>&"]/g, "");
    const glyph = i < 0 ? `initials:${letters}` : `g${i}`;
    let hue = parseInt(app.fingerprint.slice(0, 4), 16) % 360;
    const near = (h) => taken.some((t) => t.glyph === glyph && Math.min(Math.abs(t.hue - h), 360 - Math.abs(t.hue - h)) < 40);
    for (let n = 0; n < 8 && near(hue); n++) hue = (hue + 137.5) % 360;
    taken.push({ glyph, hue });
    const body = i < 0
      ? `<text x="32" y="40.5" text-anchor="middle" font-family="Geist,Inter,Segoe UI,sans-serif" font-size="21" font-weight="600" fill="#fff">${letters}</text>`
      : `<g transform="translate(16 16) scale(1.333)" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[i][1]}</g>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${Math.round(hue)} 52% 56%)"/><stop offset="1" stop-color="hsl(${Math.round(hue + 22) % 360} 58% 38%)"/></linearGradient></defs><rect width="64" height="64" fill="url(#t)"/>${body}</svg>`;
    app.icon = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
}

const at = process.argv.indexOf("--pointer");
const local = at > 0 ? process.argv[at + 1] : null;
if (at > 0 && !local) throw new Error("--pointer needs the path of index/current.json");
const pointer = local ? JSON.parse(await readFile(local, "utf8")) : await (await fetch(POINTER, { cache: "no-store" })).json();
if (!/^[0-9a-f]{64}$/.test(pointer?.sha256 ?? "")) throw new Error("the index pointer names no SHA-256");
const bytes = local ? await readFile(join(dirname(local), `${pointer.sha256}.json`)) : Buffer.from(await (await fetch(new URL(`${pointer.sha256}.json`, POINTER))).arrayBuffer());
if (createHash("sha256").update(bytes).digest("hex") !== pointer.sha256) throw new Error("the index snapshot is not the SHA-256 its pointer names");
const index = JSON.parse(bytes.toString("utf8"));

if (process.argv.includes("--check")) {
  const current = await readFile(OUT, "utf8").catch(() => "");
  const held = /"index":"([0-9a-f]{64})"/.exec(current)?.[1];
  console.log(held === pointer.sha256 ? `unchanged ${held}` : `changed ${held ?? "none"} -> ${pointer.sha256}`);
  process.exit(held === pointer.sha256 ? 0 : 1);
}

const apps = [];
for (const app of index.apps ?? []) {
  if (typeof app?.name !== "string" || !https(app.live) || !/^[0-9a-f]{64}$/.test(app.fingerprint ?? "")) continue;
  const passed = nat(app.examples?.passed);
  const total = nat(app.examples?.total);
  if (passed === null || total === null) continue;
  if (https(app.repository) && Object.hasOwn(WITHHELD, app.repository.toLowerCase())) continue;
  apps.push({
    name: text(app.name, 80),
    address: text(app.address, 80),
    owner: text(app.owner, 60),
    purpose: text(app.purpose, 600),
    tagline: text(TAGLINES[(https(app.upstream) ? app.upstream : app.repository ?? "").toLowerCase()] ?? "", 80),
    proposition: text(app.proposition, 400),
    live: app.live,
    repository: https(app.repository) ? app.repository : "",
    // A fork standing in for its upstream is listed and categorised as the upstream.
    ...(https(app.upstream) ? { upstream: app.upstream } : {}),
    fingerprint: app.fingerprint,
    holo: /^[0-9a-f]{64}$/.test(app.holo?.sha256 ?? "") && https(app.holo?.url) ? { sha256: app.holo.sha256, url: app.holo.url, bytes: nat(app.holo.bytes) ?? 0 } : null,
    passed,
    total,
    stars: nat(app.stars) ?? 0,
    // The template's own icon (…/icons/icon-192.png, as the holospace frame's TEMPLATE_ICON reads it) is no app's.
    icon: TEMPLATE_ICON.test(https(app.icon) ? new URL(app.icon).pathname : "") ? null : await image(app.icon, ICON_MAXIMUM),
  });
  apps.at(-1).category = CATEGORY[(https(app.upstream) ? app.upstream : app.repository)?.toLowerCase()] ?? categoryOf(apps.at(-1));
}
apps.sort((a, b) => a.fingerprint.localeCompare(b.fingerprint));
// The unverified games, in the file's order after every verified app. Each is keyed by its repository, never by a
// fingerprint, since it has no holo; the page labels it Not verified and opens its own site.
// A game the registry already lists, from its own repository or from a fork standing in for it (upstream), runs in
// the holospace like any other app, so it is no longer shown here.
const hosted = new Set((index.apps ?? []).flatMap((app) => [app.repository, app.upstream]).filter(https).map((u) => u.toLowerCase()));
const external = EXTERNAL.filter((game) => https(game.live) && https(game.repository) && !hosted.has(game.repository.toLowerCase())).map((game) => ({
  name: text(game.name, 80),
  owner: text(game.owner, 60),
  purpose: text(game.purpose, 600),
  tagline: text(game.tagline, 80),
  live: game.live,
  repository: game.repository,
  fingerprint: `external:${game.repository.toLowerCase()}`,
  external: true,
  holo: null,
  category: CATEGORY[game.repository.toLowerCase()] ?? "Games",
  icon: null,
}));
markAll([...apps, ...external]);
// Each app's cover: a picture of it running (tools/covers.mjs). --no-capture uses only the covers already kept.
const covers = await captureCovers([...apps, ...external], { open: !process.argv.includes("--no-capture") });
for (const app of [...apps, ...external]) app.cover = covers.get(coverKey(app)) ?? null;

const catalog = {
  index: pointer.sha256,
  registry: POINTER,
  rejected: Number.isInteger(index.rejected) ? index.rejected : Array.isArray(index.rejected) ? index.rejected.length : 0,
  apps,
  external,
};
await writeFile(OUT, `// Written by tools/catalog.mjs from the Prism registry's index. Do not edit; run it again.\nglobalThis.catalog = Object.freeze(${JSON.stringify(catalog)});\n`);
console.log(`catalog: ${apps.length} apps and ${external.length} unverified games (${[...apps, ...external].filter((a) => a.cover).length} covers) from index ${pointer.sha256}, ${apps.filter((a) => a.icon).length} icons, ${catalog.rejected} rejected`);
