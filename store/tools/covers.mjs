// Covers: a picture of each app as it runs, for the store's feature and stories. Each listed app is opened in the
// holospace, exactly as the store opens it (by its holo's SHA-256, embedded), in headless Chromium; an unverified game
// opens its own page. The picture is taken once the app has drawn something (a blank or still-loading window
// compresses to almost nothing, a drawn one does not), and kept in covers/ named by what it shows: the holo's SHA-256,
// or the page's address. An app whose holo has not changed is never opened again. An app that never draws gets no
// cover, and the store shows its icon instead.
//
// Playwright is optional: without it, captureCovers returns the covers already kept and opens nothing.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const HOLOSPACE = "https://hologram-technologies.github.io/holospace-shell/space.html";
const DIR = new URL("../covers/", import.meta.url);
// Tall enough that the app's own frame, below the holospace's bar, is about 16:9.
const VIEWPORT = { width: 1280, height: 760 };
// A drawn 1280×720 page is tens of kilobytes as PNG; a blank or spinner-only window is a few.
const DRAWN_BYTES = 30 * 1024;
const QUALITY = 60;
const SETTLE_MS = 3000;
const LIMIT_MS = 90000;

const keyOf = (app) => (app.holo ? app.holo.sha256 : createHash("sha256").update(app.live).digest("hex"));
const urlOf = (app) => (app.holo ? `${HOLOSPACE}#${new URLSearchParams({ app: `sha256:${app.holo.sha256}`, holo: app.holo.url, embed: "1" })}` : app.live);

async function capture(browser, app) {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  try {
    await page.goto(urlOf(app), { waitUntil: "load", timeout: 60000 });
    const started = Date.now();
    while (Date.now() - started < LIMIT_MS) {
      await page.waitForTimeout(2000);
      if ((await page.screenshot({ type: "png" })).length >= DRAWN_BYTES) {
        await page.waitForTimeout(SETTLE_MS);
        // Only the app: the frame it runs in, not the holospace's bar above it.
        const clip = app.holo ? await page.locator('iframe[title="The app"]').boundingBox().catch(() => null) : null;
        return await page.screenshot({ type: "jpeg", quality: QUALITY, ...(clip ? { clip } : {}) });
      }
    }
    return null;
  } finally {
    await page.close();
  }
}

/** A data: URL per app key, for every app that has (or now gets) a cover. */
export async function captureCovers(apps, { open = true } = {}) {
  await mkdir(DIR, { recursive: true });
  const covers = new Map();
  const missing = [];
  for (const app of apps) {
    const bytes = await readFile(new URL(`${keyOf(app)}.jpg`, DIR)).catch(() => null);
    if (bytes) covers.set(keyOf(app), bytes);
    else missing.push(app);
  }
  if (open && missing.length) {
    let chromium = null;
    try {
      ({ chromium } = await import("playwright"));
    } catch {
      console.log(`covers: playwright is not installed, so ${missing.length} apps keep their icon`);
    }
    if (chromium) {
      const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
      try {
        for (const app of missing) {
          const bytes = await capture(browser, app).catch((error) => (console.log(`covers: ${app.name}: ${error.message}`), null));
          if (!bytes) { console.log(`covers: ${app.name} drew nothing, so it keeps its icon`); continue; }
          await writeFile(new URL(`${keyOf(app)}.jpg`, DIR), bytes);
          covers.set(keyOf(app), bytes);
          console.log(`covers: ${app.name}, ${Math.round(bytes.length / 1024)} KB`);
        }
      } finally {
        await browser.close();
      }
    }
  }
  return new Map([...covers].map(([key, bytes]) => [key, `data:image/jpeg;base64,${bytes.toString("base64")}`]));
}

export { keyOf as coverKey };
