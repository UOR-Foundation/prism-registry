// The store's page. The model decides which apps are listed and in what order; this file reads the catalog
// (catalog.js, written from the Prism registry's index by tools/catalog.mjs), asks the model, and shows the answers.
// No rule lives here (R1): the categories and marks are the catalog's data, and every list keeps the model's order.
//
// The protocol, one request and one answer, both plain text, every number six decimal digits:
//   admit <passed> <total>                         answer: listed | hidden
//   order <stars> <examples> <stars> <examples>    answer: first | second | tie
//   anything else                                  answer: invalid request
// A tie is only ever two identical keys (Contract.tie_only_for_equal_keys); the page then keeps the fingerprints'
// order, so the same index always shows the same page.
//
// The page: categories in a sidebar (a select on a phone), Discover with one feature, three stories and every app,
// a page per category, search, and an app's own page. Spacing and title sizes step by the golden ratio, in Fibonacci
// pixels (8, 13, 21, 34, 55, 89), and the page takes the whole width: store.css holds those proportions in tokens.
// Body text is the system's 14 on 20 throughout; only titles are larger.
// Nothing is cut: previews say an app's one line, whole, and its page says all it does.
const { invoke } = globalThis.prism;
const catalog = globalThis.catalog ?? { apps: [] };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const six = (n) => String(n).padStart(6, '0');
// An app's opening sentence, whole, in the publisher's words; and its line: the store's few plain words for what it
// does for you (catalog tagline), else that sentence. Previews say the line; the app's own page says everything.
const first = (s) => { const t = String(s ?? '').split(/(?<=\.)\s/)[0].trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const line = (app) => app.tagline || first(app.purpose);
// The unverified games (catalog.external) are shown after every listed app, labelled so; the model lists only verified apps.
const external = catalog.external ?? [];
const byKey = new Map([...catalog.apps, ...external].map((app) => [app.fingerprint, app]));
// Each category's icon, written out whole: the build bundles only the icons it finds named in the page's files.
const ICONS = {
  Discover: '<span data-slot="icon" data-icon="sparkles" aria-hidden="true"></span>',
  Games: '<span data-slot="icon" data-icon="gamepad-2" aria-hidden="true"></span>',
  Finance: '<span data-slot="icon" data-icon="wallet" aria-hidden="true"></span>',
  'Health & Fitness': '<span data-slot="icon" data-icon="dumbbell" aria-hidden="true"></span>',
  Events: '<span data-slot="icon" data-icon="calendar" aria-hidden="true"></span>',
  Commerce: '<span data-slot="icon" data-icon="truck" aria-hidden="true"></span>',
  'Developer Tools': '<span data-slot="icon" data-icon="terminal" aria-hidden="true"></span>',
  Security: '<span data-slot="icon" data-icon="shield-check" aria-hidden="true"></span>',
  Community: '<span data-slot="icon" data-icon="users" aria-hidden="true"></span>',
  Utilities: '<span data-slot="icon" data-icon="sliders-horizontal" aria-hidden="true"></span>',
  Education: '<span data-slot="icon" data-icon="graduation-cap" aria-hidden="true"></span>',
  Productivity: '<span data-slot="icon" data-icon="layout-dashboard" aria-hidden="true"></span>',
};
const OTHER = '<span data-slot="icon" data-icon="grid-3x3" aria-hidden="true"></span>';
const glyph = (name) => ICONS[name] ?? OTHER;
let listed = [];
let shown = [];
let categories = [];
let where = 'Discover';

async function admitted(app) {
  const answer = await invoke(`admit ${six(app.passed)} ${six(app.total)}`);
  if (answer !== 'listed' && answer !== 'hidden') throw new Error(answer);
  return answer === 'listed';
}

async function before(a, b) {
  const answer = await invoke(`order ${six(a.stars)} ${six(a.total)} ${six(b.stars)} ${six(b.total)}`);
  if (answer === 'first') return true;
  if (answer === 'second') return false;
  if (answer === 'tie') return a.fingerprint < b.fingerprint;
  throw new Error(answer);
}

// Merge sort, so the page asks the model about n log n pairs and nothing else decides the order.
async function sorted(list) {
  if (list.length < 2) return list;
  const middle = list.length >> 1;
  const [left, right] = [await sorted(list.slice(0, middle)), await sorted(list.slice(middle))];
  const out = [];
  while (left.length && right.length) out.push((await before(left[0], right[0])) ? left.shift() : right.shift());
  return [...out, ...left, ...right];
}

// Open runs the app in a holospace, by the SHA-256 the index names its holo by and where it is published: the
// holospace takes the bytes only if they are that name. The holospace running this store opens it, in place or in
// its host's window. An app the index names no holo for opens its own page instead.
const HOLOSPACE = 'https://hologram-technologies.github.io/holospace-shell/space.html';
const opens = (app) => (app.holo ? `${HOLOSPACE}#${new URLSearchParams({ app: `sha256:${app.holo.sha256}`, holo: app.holo.url })}` : app.live);
const open = (app, variant = 'secondary') => `<a data-slot="button" data-variant="${variant}" data-size="sm" class="rounded-full px-5 shrink-0" href="${esc(opens(app))}" target="_blank" rel="noopener" aria-label="Open ${esc(app.name)}">Open</a>`;
const icon = (app, size) => `<img src="${esc(app.icon)}" alt="" class="${size} rounded-xl border object-cover shrink-0">`;
// An app's cover: a picture of it running (tools/covers.mjs), filling its box; an app with none shows its icon on a
// quiet panel instead.
const cover = (app, size) => (app.cover
  ? `<img src="${esc(app.cover)}" alt="" class="absolute inset-0 size-full object-cover">`
  : `<span class="absolute inset-0 grid place-items-center bg-muted">${icon(app, size)}</span>`);
const title = (text) => `<h1 data-store="title" class="font-display font-bold tracking-display text-balance">${esc(text)}</h1>`;
const heading = (text) => `<h2 data-store="heading" class="font-display font-semibold tracking-tight">${esc(text)}</h2>`;

// A row: the icon, the name and its line, and Open. The rest of the row opens its page. The line always takes two
// rows (reserved when shorter), so every row has the same shape.
function row(app) {
  return `<div data-slot="item" role="listitem" class="items-start gap-3 px-0">
    <button type="button" class="flex flex-1 min-w-0 items-start gap-3 text-start cursor-pointer" data-key="${esc(app.fingerprint)}">
      ${icon(app, 'size-16')}
      <span class="grid min-w-0 gap-1">
        <span class="font-semibold text-pretty">${esc(app.name)}${app.external ? ' <span class="text-xs font-normal text-muted-foreground">· Not verified</span>' : ''}</span>
        <span class="text-muted-foreground text-pretty line-clamp-2 min-h-10">${esc(line(app))}</span>
      </span>
    </button>
    <div data-slot="item-actions" class="pt-3">${open(app)}</div>
  </div>`;
}
const rows = (list) => `<div data-slot="item-group" role="list" data-store="rows">${list.map(row).join('')}</div>`;

// The feature: one app at a time, its cover filling the card and its category, name, line and Open on a panel
// across the cover's foot (below it on a phone, where the panel would hide it), turning every 6 seconds. It spans
// the page and grows with the window, never taller than the screen leaves room for.
function feature(apps) {
  const slides = apps.map((app, i) => `<div class="relative w-full overflow-hidden rounded-xl border" data-slide="${i}"${i ? ' hidden' : ''}>
      <button type="button" data-store="cover" class="relative block w-full aspect-video cursor-pointer" data-key="${esc(app.fingerprint)}" aria-label="${esc(app.name)}">${cover(app, 'size-24')}</button>
      <div data-store="panel" class="lg:absolute bottom-0 left-0 right-0 flex items-end justify-between bg-card border-t">
        <button type="button" class="grid gap-2 min-w-0 text-start cursor-pointer" data-key="${esc(app.fingerprint)}">
          <span data-slot="eyebrow" class="text-brand">${esc(app.category)}</span>
          <span data-store="feature-name" class="font-display font-bold tracking-display text-balance">${esc(app.name)}</span>
          <span class="text-muted-foreground text-pretty line-clamp-2">${esc(line(app))}</span>
        </button>
        ${open(app, 'default')}
      </div>
    </div>`).join('');
  const dots = apps.length > 1 ? `<div class="flex justify-center gap-2 pt-5" role="group" aria-label="Featured apps">${apps.map((app, i) => `<button type="button" class="size-2 rounded-full cursor-pointer ${i ? 'bg-foreground/20' : 'bg-foreground'}" data-dot="${i}" aria-label="${esc(app.name)}"${i ? '' : ' aria-current="true"'}></button>`).join('')}</div>` : '';
  return `<section aria-roledescription="carousel" aria-label="Featured" id="hero">${slides}${dots}</section>`;
}

// The stories: the app's cover, its category, name and line (two rows, always), and Open. The rest opens its page.
// Up to six are written; store.css shows as many as fill one row (four on a phone or tablet, two rows of two there).
function stories(apps) {
  return `<div data-store="stories">${apps.map((app) => `<div class="grid gap-2 content-start">
      <button type="button" class="grid gap-2 content-start text-start cursor-pointer" data-key="${esc(app.fingerprint)}">
        <span class="relative block w-full aspect-video overflow-hidden rounded-xl">${cover(app, 'size-16')}</span>
        <p data-slot="eyebrow" class="pt-2">${esc(app.category)}</p>
        <h3 data-store="name" class="font-semibold truncate">${esc(app.name)}</h3>
        <p class="text-muted-foreground text-pretty line-clamp-2 min-h-10">${esc(line(app))}</p>
      </button>
      <div class="pt-2">${open(app)}</div>
    </div>`).join('')}</div>`;
}

// The sidebar and the phone's select: Discover, then every category with its icon. Where you are is marked.
function navigation() {
  const names = ['Discover', ...categories.map(([name]) => name)];
  $('nav').innerHTML = names.map((name) => `<li data-slot="sidebar-menu-item"><button type="button" data-slot="sidebar-menu-button" data-go="${esc(name)}"${name === where ? ' data-active="true" aria-current="page"' : ''}>${glyph(name)}<span>${esc(name)}</span></button></li>`).join('');
  $('pick').innerHTML = names.map((name) => `<option value="${esc(name)}"${name === where ? ' selected' : ''}>${esc(name)}</option>`).join('');
}

// The feature: these three, in this order, as far as the store shows them, by repository name (whoever publishes
// it); the first three apps otherwise. The stories under it are the next six apps, the feature's left out.
const FEATURED = ['prism-serpent', 'uor-cs1.618', 'frontiers-and-foundations'];
const featured = () => {
  const picks = FEATURED.map((repo) => shown.find((app) => (app.repository ?? '').toLowerCase().split('/').pop() === repo)).filter(Boolean);
  return picks.length ? picks : listed.slice(0, 3);
};

function go(name) {
  where = name;
  $('search').value = '';
  $('search-small').value = '';
  if (name === 'Discover') {
    $('view').innerHTML = `${title('Discover')}
      ${feature(featured())}
      ${stories(listed.filter((app) => !featured().includes(app)).slice(0, 6))}
      <section class="grid gap-5">${heading('Every app')}${rows(shown)}</section>`;
  } else {
    const apps = categories.find(([n]) => n === name)?.[1] ?? [];
    $('view').innerHTML = `${title(name)}${rows(apps)}`;
  }
  navigation();
  scrollTo({ top: 0 });
}

// Search, as you type: by name, maker, category or what the app does, in the model's order.
function find(text) {
  const q = text.trim().toLowerCase();
  if (!q) return go(where);
  const hits = shown.filter((app) => [app.name, app.owner, app.category, app.purpose].some((f) => String(f ?? '').toLowerCase().includes(q)));
  $('view').innerHTML = `${title(`Results for “${text.trim()}”`)}${hits.length ? rows(hits) : '<div data-slot="empty"><h3>No app matches</h3><p>Try a name, a maker or what you want to do.</p></div>'}`;
}

// An app's own page: its line, its facts in one row, all it says it does, and its guarantee.
let backTo = null;
function openApp(app) {
  backTo = scrollY;
  const kb = app.holo?.bytes ? Math.max(1, Math.round(app.holo.bytes / 1024)) : null;
  let cells = 0;
  // A thin line between facts, none before the first.
  const fact = (label, value) => { const edge = cells++ ? 'border-l' : ''; return `<div class="grid gap-1 px-5 text-center min-w-0 ${edge}"><p data-slot="eyebrow">${label}</p><p data-store="name" class="font-semibold tabular-nums">${value}</p></div>`; };
  $('view').innerHTML = `
    <div><button type="button" data-slot="button" data-variant="ghost" data-size="sm" id="back"><span data-slot="icon" data-icon="chevron-left" aria-hidden="true"></span>Back</button></div>
    <header class="flex flex-wrap items-center gap-8">
      ${icon(app, 'size-24')}
      <div class="grid flex-1 gap-2 min-w-0">
        <h1 data-store="title" class="font-display font-bold tracking-display text-balance">${esc(app.name)}</h1>
        <p class="text-muted-foreground text-pretty line-clamp-2">${esc(line(app))}</p>
        <div class="flex items-center gap-3 pt-3">${open(app, 'default')}${app.external ? '<span data-slot="status" data-tone="warning">Not verified</span>' : '<span data-slot="status" data-tone="success">Verified</span>'}</div>
      </div>
    </header>
    <div data-store="measure" class="grid grid-cols-2 gap-y-5 border-t border-b py-5 md:grid-cols-4">
      ${fact('Category', esc(app.category))}
      ${fact('Examples', app.external ? '–' : `${app.passed} of ${app.total}`)}
      ${fact('Maker', esc(app.owner || '–'))}
      ${fact('Size', kb ? `${kb} KB` : '–')}
    </div>
    ${app.cover ? `<section class="grid gap-3">${heading('Preview')}<span class="relative block w-full aspect-video overflow-hidden rounded-xl border">${cover(app, 'size-24')}</span></section>` : ''}
    <section class="grid gap-3 max-w-prose">${heading('About')}<p class="text-muted-foreground text-pretty">${esc(app.purpose)}</p></section>
    ${app.proposition ? `<section class="grid gap-3 max-w-prose">${heading('Guarantee')}<p class="text-pretty">${esc(app.proposition)}</p></section>` : ''}
    ${app.repository ? `<p><a data-slot="button" data-variant="link" class="p-0" href="${esc(app.repository)}" target="_blank" rel="noopener">Source code<span data-slot="icon" data-icon="arrow-up-right" aria-hidden="true"></span></a></p>` : ''}`;
  scrollTo({ top: 0 });
  $('back').focus();
}
function back() {
  const y = backTo;
  go(where);
  if (y !== null) scrollTo({ top: y });
}

// The feature turns every 6 seconds, rests while it is pointed at or focused, and never moves for a reader who asks
// for reduced motion.
let slide = 0;
let resting = false;
function show(i) {
  const hero = $('hero');
  if (!hero) return;
  slide = i;
  for (const s of hero.querySelectorAll('[data-slide]')) s.hidden = Number(s.dataset.slide) !== i;
  for (const d of hero.querySelectorAll('[data-dot]')) {
    const on = Number(d.dataset.dot) === i;
    d.classList.toggle('bg-foreground', on);
    d.classList.toggle('bg-foreground/20', !on);
    d.toggleAttribute('aria-current', on);
  }
}
setInterval(() => {
  const hero = $('hero');
  if (!hero || resting || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const count = hero.querySelectorAll('[data-slide]').length;
  if (count > 1) show((slide + 1) % count);
}, 6000);
document.addEventListener('pointerover', (event) => { resting = !!event.target.closest('#hero'); });
document.addEventListener('focusin', (event) => { resting = !!event.target.closest('#hero'); });

document.addEventListener('click', (event) => {
  const to = event.target.closest('[data-go]');
  if (to) { event.preventDefault(); return go(to.dataset.go); }
  const dot = event.target.closest('[data-dot]');
  if (dot) return show(Number(dot.dataset.dot));
  if (event.target.closest('#back')) return back();
  const key = event.target.closest('[data-key]');
  if (key && byKey.has(key.dataset.key)) openApp(byKey.get(key.dataset.key));
});
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && $('back')) back(); });
for (const box of ['search', 'search-small']) $(box).addEventListener('input', (event) => find(event.target.value));
$('pick').addEventListener('change', (event) => go(event.target.value));

(async () => {
  try {
    const answers = await Promise.all(catalog.apps.map(admitted));
    listed = await sorted(catalog.apps.filter((_, i) => answers[i]));
    // Categories in the order their best app holds, each keeping the model's order within it.
    const groups = new Map();
    shown = [...listed, ...external];
    for (const app of shown) groups.set(app.category, [...(groups.get(app.category) ?? []), app]);
    categories = [...groups];
    if (listed.length) go('Discover');
    else $('state').innerHTML = '<div data-slot="empty"><h3>No apps yet</h3><p>Apps appear here once the Prism registry has checked them.</p></div>';
  } catch (error) {
    $('state').innerHTML = `<div data-slot="alert" data-variant="destructive" role="alert"><p data-slot="alert-title">The store could not list its apps</p><p data-slot="alert-description">${esc(error.message)}</p></div>`;
  } finally {
    $('main').removeAttribute('aria-busy');
  }
})();
