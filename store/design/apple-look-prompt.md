# Prompt: give the Prism App Store the feel of Apple's App Store

Rebuild the view of the Prism App Store (`app/view/index.html` and `app/view/app.js`) so it looks and feels like Apple's App Store on the Mac and iPad: clean, sharp, premium, quiet. Change only the view. The model, the catalog, the protocol and the order of apps stay exactly as they are (rule R1: no rule lives in the page).

## What to take from Apple's App Store

Study it for these qualities, not to copy its brand, names, icons or artwork.

1. Content is the interface. Big artwork, big app icons, very little chrome. Every surface exists to show an app.
2. One dark, calm canvas: white titles, grey secondary text and very few strong actions. The colours themselves are Foundry's (see Style).
3. A left sidebar for navigation, and a wide content column on the right. Here, the sidebar is Foundry's (see Screens).
4. A large hero card at the top of Discover: full-bleed artwork, a small uppercase eyebrow, a bold title, one plain sentence, page dots.
5. Editorial cards in rows of three: artwork with rounded corners on top, then eyebrow, title and one or two lines of description below, outside the image.
6. App rows in three columns: a rounded-square icon, the name, one truncated line of description, and a pill button on the right.
7. Section titles are bold and sentence case, with a chevron when the section leads somewhere.
8. The app page: a large icon, the name, a one-line subtitle, the action pill and a share button, then one strip of facts separated by thin dividers, then the description, then a preview image.
9. Text is never more than two lines in a card. Long text is clamped and shown on the app page.

## Style: exactly Foundry's

Apple's App Store gives the structure. Prism Foundry gives every colour, font, surface and motion, so the store and Foundry read as one product. The sources are UOR-Foundation/foundry `studio/shell/brand.css` (the Hologram brand kit's tokens) and `appearance.css`.

- **Look.** Use Immersive.
  - **Ground:** `--sidebar` (#1e1c1b).
  - **Window:** shows a photo, `0wFwSZn6I-I` (the dark sculpture from the shell frame's backdrops), cover-fitted over `--background-darker` (#151312). It stays still while the content scrolls.
  - **Glass:** panels are `--card` (rgb 30 28 27 / .74) or `--popover` (/ .94) under a 24 px blur with saturation 1.2, with a hairline edge `--border` (#ffffff1a).
- **Window.** Inset 8 px on the top, right and bottom from the ground (the margin is visible on the right), with a hairline border and 13 px corners, so the photo is clipped inside it.
- **Header bar.** 48 px tall, with a hairline under it. The current place is in 18 px semibold. The round 30 px Appearance and Full screen buttons use `--popover` with a hairline edge, at 85% opacity, rising to 100% with a 1 px lift on hover.
- **Fonts.**
  - Archivo (`--font-display`) for titles, with tracking -0.03em.
  - Geist (`--font-sans`) for everything else.
  - Nothing smaller than 14 px.
  - Uppercase labels use `--tracking-caps` (0.22em), only for short words such as "Featured". Never use it on a developer's handle; that reads "by humuhumu33" in normal case.
- **Colour.**
  - Text: `--foreground` (#f6f5f4); secondary text `--muted-foreground` (#a6a4a2).
  - The one strong action is the primary pill, `--primary` (#e7e5e3) with `--primary-foreground` text, as in Foundry's "New app".
  - The quiet action is a glass pill on `--muted` with a hairline edge.
  - There is no blue anywhere. Green (`--success`) is used only for "Verified".
- **Corners.** 21 px for panels and the search field, 13 px for images, icons and the window, 10 px (`--radius`) for sidebar items, fully round for pills.
- **Stage.** Discover opens on Foundry's home stage:
  - It fills the window less 89 px, so the next panel peeks up from the bottom.
  - The headline is "Discover apps built with *Prism*", in Archivo bold, from 34 to 55 px as the window grows; "Prism" is in the reader's own serif, italic.
  - Below it is one glass search field with 21 px corners and a faint spectrum line on its bottom edge.
  - Then the first three apps as frosted chips, each with its mark.
- **Motion.** Hover changes take 140 ms. A card or chip lifts 1 px and turns to `--popover`. There is no other movement.
- **Inside a holospace.** The frame owns the theme (light, dark or Immersive) and the photo. The page therefore uses only the design system's tokens and a transparent background, so the frame's choice shows through. The preview draws the photo itself only to stand in for the frame.

## Remove

1. The "Proved model" badge, the shield tip at the bottom, the "Most starred first" label and the line about the registry's index.
2. Fingerprints, blake3 and sha256 hashes, holo, holo:// addresses, "examples", "vectors", "model", "verdict" and "index" anywhere a person reads them.
3. The detail sheet. The app page replaces it.
4. Anything shown twice. An app appears once per section, and a fact appears once per page.

## Words

Use plain words a first-time visitor understands.

| Was | Now |
| --- | --- |
| 86 of 86 examples pass | Tests: 86 of 86 pass |
| Proved model / verified | a single small "Verified" mark beside the developer, nothing more |
| What its model guarantees | Guarantee |
| owner | Developer |
| holo size | Size |
| repository | Source code |
| Open | Open, in a pill |

Show only the first sentence of an app's purpose as its subtitle. Capitalise its first letter. Put the full purpose under "About" on the app page.

## The golden ratio

Every proportion comes from phi, 1.618, by a Fibonacci-like sequence: 8, 13, 21, 34, 55, 89. The design gate refuses arbitrary sizes such as `w-[233px]`, so each value snaps to the nearest step the design system allows:

| Role | Golden value | Class |
| --- | --- | --- |
| Tight gap (icon to text) | 13 px | `gap-3` (12) |
| Card inner gap | 21 px | `gap-5` (20) |
| Gap between cards | 34 px | `gap-8` (32) |
| Gap between sections | 55 px | `gap-12` (48) |
| Page top padding | 89 px | `py-24` (96) |
| Small icon | 40 px | `size-10` |
| Row icon | 40 x 1.618 = 65 px | `size-16` (64) |
| App page icon | 64 x 1.618 = 104 px | `size-24` (96) |
| Body text | 16 px | `text-base` |
| Section title | 16 x 1.618 = 26 px | `text-2xl` (24) |
| Page title | 26 x 1.618 = 42 px | `text-5xl` (48) |
| Hero title | 42 x 1.618 = 68 px | `text-6xl` (60) |
| Layout split, hero text to art | 1 : 1.618 | 5 columns: 2 and 3 |
| Card artwork | 1.618 : 1 | `aspect-video` (1.78), the nearest allowed |

Two things cannot be exact. The design system has no golden aspect ratio and no radius above `rounded-xl`. If exact phi matters, add `aspect-golden` and the golden spacing steps to the design system as an owner change, not in this app.

## Icons: every app its own

No two apps may show the same icon.

- **Template icons are not the app's own.** Every icon in today's index is the template's default: its address ends in `/icons/icon-192.png`, the path the shell's frame already treats as "no icon of its own" (`TEMPLATE_ICON` in holospace-shell `frame.mjs`). `tools/catalog.mjs` drops an icon at that path and keeps any other.
- **An app without its own icon gets a mark,** written by `tools/catalog.mjs` into `catalog.js` as an SVG data image, so the page needs no new rule or class.
  - The mark is a white line glyph on a rounded tile with a diagonal gradient.
  - The glyph is the first rule whose words appear in the app's name or the first sentence of its purpose. The rules are the shell's, plus marathon, shipping, RSVP, platform and decision, in the order the preview uses, which puts tax before calendar and community before charts.
  - An app no rule matches gets its initials: two words give their first letters, one word its first two letters, letters before digits ("cs1.618" reads CS).
- **The tile's colour comes from the fingerprint.** Its hue is the fingerprint's first four hex digits, modulo 360, so it never changes between builds.
- **Collisions.** Walking the apps in the model's order, when an app would share a glyph with an earlier app within 40 degrees of hue, its hue turns by the golden angle, 137.5 degrees, until it is clear (at most 8 turns).
- **Check:** in the built page, the number of distinct icon sources equals the number of apps.

The shell's suggestion marks should use the same rules, so an app looks the same in the store and in the address bar. That change belongs in holospace-shell, not in this app.

## Screens

**Layout and sidebar.** Use the same layout and sidebar as Prism Foundry (UOR-Foundation/foundry, `studio/shell/appearance.css`), so the two products feel like one family.

- **Ground.** The page is near-black.
- **Sidebar.** On the left, 233 px wide (144 x 1.618, Foundry's width), with no background of its own. It holds, top to bottom:
  - the Prism mark and "Prism App Store"
  - a light primary button "New app", which opens Foundry (https://uor-foundation.github.io/foundry/) in a new tab
  - Discover, with a home icon
  - Search
  - All apps, with a grid icon

  Items are 40 px tall, with 20 px line icons and a 13 px gap between icon and label. The current item sits on a slightly lighter pill. There are no categories, because the index has none, and nothing sits at the bottom, because the store has no account or settings.
- **Rail.** The sidebar folds to a 56 px rail of icons, each with its name as a tooltip. The toggle button in the window's header and Ctrl+B (Cmd+B on a Mac) fold and unfold it, and the choice is remembered.
- **Window.** The page sits in a window inset 8 px from the ground on the top, right and bottom, with a hairline border and 13 px corners. Only the window scrolls, never the sidebar.
- **Header.** A 56 px header bar runs across the top of the window:
  - the sidebar toggle, a thin divider and the current place ("Discover", "Search", "All apps", or the app's name on its page)
  - on the right, round Appearance and Full screen buttons
  - in Search, the search field also appears here, before those buttons, and takes focus
- **No repeated title.** There is no big page title under the header, because the header already says where you are.
- **Small screens.** Under 768 px the window fills the screen with no inset, and the sidebar opens as a drawer from the toggle.

The Prism design system may not have Foundry's sidebar components. Probe `data-slot="sidebar"` with `prism-code check` first; if it is refused, build the sidebar from `nav`, `button` and the icon slot. 233 px is not an allowed width: `w-56`, `w-58` and `w-60` are refused and `w-64` (256 px) is accepted, so use `w-64` unless the design system gains a 233 px step.

**Discover:**

1. The stage (see Style). Typing in its field moves to Search with the same words, and a chip opens its app.
2. Hero carousel of the first three apps in the model's order. Each slide splits 2 : 3: eyebrow "Featured", the name and the subtitle on the left, and the app's card image, framed and lifted, on the right. Never lay text over a card image, because the card already carries its own text. Dots, auto-advance every 6 seconds, paused on hover and when the reader prefers reduced motion.
3. A row of three editorial cards for the next three apps. The eyebrow is the developer, then the name, then the subtitle.
4. "All apps" as rows in three columns, every listed app in the model's order: icon, name, subtitle on one line, an "Open" pill.

**Search:** the same rows, filtered as now. The title is the number of results, and a short empty state appears when nothing matches.

**App page:** opens in place when an app is clicked, with a back chevron at top left.

1. No banner. The card image already shows the app's name and text, so it appears once, under Preview.
2. The header: icon `size-24`, name `text-3xl`, subtitle, "Open" pill, share button.
3. The fact strip, five cells divided by thin vertical lines, each cell an uppercase label, a large value and a small caption:
   - Stars
   - Tests, as 86/86 with the caption "pass"
   - Developer, with an avatar
   - Size, in KB
   - Source code, linking to GitHub
4. "About": the full purpose.
5. "Guarantee": the proposition, plain text in a quiet card.
6. "Preview": the card image, large.

## Rules the build must keep

1. Only `data-slot` components and Tailwind classes the design gate accepts. No inline style, no style element, no hex colour. Probe a class with `prism-code check` before relying on it.
2. A Prism app's page has no network. Every image comes from `catalog.js` as data.
3. The page still asks the model `admit` for every app and `order` for every comparison, and shows exactly that order.
4. Keyboard: every card and row is a button, focus is visible, Escape and the back chevron leave the app page, and "/" focuses search.
5. Works from 375 px wide upward. Under `lg` the sidebar becomes a top bar, rows go to one column and the fact strip scrolls sideways.

## Done

- `prism-code check` passes with no `design.` diagnostics, `build` replays all 21 vectors, and `verify` exits 0.
- No hash, "holo", "model" or "examples" text is visible on any screen.
- Every spacing and type size is the class in the golden table.
