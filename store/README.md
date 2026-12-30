# Prism App Store

<picture>
  <source srcset="assets/readme-banner.webp" type="image/webp">
  <img src="assets/readme-banner.png" alt="Prism App Store, UOR Foundation" width="100%">
</picture>

[![Registry index and store publication](https://github.com/UOR-Foundation/prism-registry/actions/workflows/index.yml/badge.svg?branch=main)](https://github.com/UOR-Foundation/prism-registry/actions/workflows/index.yml)

This store now lives in [UOR-Foundation/prism-registry](https://github.com/UOR-Foundation/prism-registry) under `store/`, folded in from UOR-Foundation/prism-app-store with its history. Run the commands below from `store/`.

**Discover curated Prism applications and inspect the modeled admission and ranking rules behind their catalog.**

[Open the store](https://uor-foundation.github.io/prism-registry/store/) · [Model rules](#what-the-model-proves) · [Catalog pipeline](#how-it-stays-populated) · [Run locally](#run-it) · [Limits](#known-limits)

The store consumes registry-reported example counts and star counts. Its model decides admission and order for supplied records; upstream discovery, editorial exclusions, featured placement, and explicitly unverified external games are distinct from that model decision. It does not independently verify every app or guarantee complete discovery.

The repository was initialized with the historical Prism starter. See [`prism-code`](https://www.npmjs.com/package/prism-code), built from [prismpm](https://github.com/UOR-Foundation/prismpm/tree/main/sdk/npm/prism-code), for current tooling and [the neutral Foundation Template](https://github.com/UOR-Foundation/template) for common governance; the existing project's locks remain binding until a qualified migration.

**Start here:** inspect [the listing rule](app/src/Contract.lex.tex) and compare `admit 000028 000028` (expected `listed`) with `admit 000019 000022` (expected `hidden`). Both are registered acceptance examples; the native qualification run described below replayed the full vector suite. This is model evidence, not a live browser test.

## What the model proves

The model is `app/src/Contract.lex.tex`. Its claims are registered in
`model/ids.toml`, specified in `features/suites/store.feature`, and listed in
the generated `CONFORMANCE.md`.

| ID | Claim | Theorems |
| --- | --- | --- |
| AS-01 | Given supplied counts, the model returns listed exactly when total is positive and passed equals total | `listed_needs_every_example`, `listed_needs_an_example`, `every_pass_is_listed` |
| AS-02 | Apps are ordered by stars, then by examples; the order is antisymmetric and ties only identical keys | `more_stars_first`, `examples_break_star_ties`, `order_is_antisymmetric`, `tie_only_for_equal_keys` |
| AS-03 | The dispatcher checks request length, command spelling, digit fields and separators before returning an answer; otherwise it returns `invalid request`. The named theorem establishes the length restriction; the other format checks are implemented in the dispatcher and covered by acceptance examples. | `accepts_exactly_a_request` |

The protocol is plain text, every number six digits:

```
admit <passed> <total>                         -> listed | hidden
order <stars> <examples> <stars> <examples>    -> first | second | tie
anything else                                  -> invalid request
```

## How it stays populated

A Prism View has no network wherever it runs, so the store cannot read the
index itself. `tools/catalog.mjs` reads the
[Prism registry's index](https://uor-foundation.github.io/prism-registry/index/current.json)
([UOR-Foundation/prism-registry](https://github.com/UOR-Foundation/prism-registry): reports discovered Prism applications and their verification and content-addressed artifact results)
the way `<prism-frame>` does (the pointer, then the snapshot it names, used only
when its SHA-256 matches) and writes `app/view/catalog.js`, carrying each app's
icon as data, and the store's one line for it (`tools/taglines.json`, by its
repository; an app with none shows its own first sentence). That file is data
only; the page asks the model about each retained registry application, not external games.

Each app's cover is a picture of it running, taken by `tools/covers.mjs` with no hand in it. The workflow opens
every listed app in the holospace in headless Chromium, exactly as the store opens it, and pictures it once it has
drawn. Covers are kept by each holo's SHA-256, so only a new or changed app is pictured again. An app that never
draws keeps its icon. The feature and the stories show covers, and every line is held to two rows.

What the store shows is curated in three data files under `tools/`. `withheld.json` names apps it does not list, each with
its reason. For now it lists only apps with a working interface of their own: no kernels, nothing that opens
blank, no bare request forms. `categories.json` names each listed app's category. `external.json` names playable
games that publish no Prism holo yet. They are appended after model-admitted registry applications in the general catalog, labelled Not verified, and open their
own site. Featured placement is a separate presentation choice. These filters determine the model's input population, not its mathematical admission function. External games are not granted verified status.

In Discover, the current page selects up to three named featured repositories from the displayed catalog; if none is present, it uses the first three model-ranked applications. This does not change the model's ranking or verify an external game.

An app missing from `categories.json` gets a category read from its own name
and first sentence (Finance, Games, Security and so on, else Utilities). An app
whose icon is the template's default gets a mark of its own instead: a line
glyph read the same way, or its initials, on a tile coloured by its
fingerprint. Both are presentation. The admitted catalog uses model answers for admission and ranking; curated exclusions and featured placement remain separate.

The registry's [index workflow](../.github/workflows/index.yml) builds the store in its own `store` job on every index run, from the index that same run has just published (`node tools/catalog.mjs --pointer`), with no secret and no write permission, and publishes it at `store/` on the registry's Pages site after successful `check`, `build` and `verify` and a check of the whole Pages artifact. When neither the index nor `store/` has changed, the published store is carried instead of rebuilt. Registry discovery and the store's explicit curation limit what appears here. A successful registry result is not a promise of inclusion. The `catalog.js` committed here is a snapshot
for local runs; the published store carries its own.

## Run it

Use Node.js 22, as selected by the registry's [index workflow](../.github/workflows/index.yml). From a checkout of this repository, use the committed catalog snapshot for a first verification; no live catalog refresh is necessary.

```sh
npx -y prism-code@0.11.3 check
npx -y prism-code@0.11.3 build
npx -y prism-code@0.11.3 verify
```

Expected first success: all three commands succeed, with 8 model theorems proved and 21 acceptance vectors replayed. The [non-publishing qualification run](https://github.com/The-UOR-Foundation-Archive/prism-app-store/actions/runs/49346898492) observed this result on the preceding candidate using the same application and pinned CLI. See [verification evidence](TEMPLATE-VERIFICATION.md).

To explore the local interface, use `npx -y prism-code@0.11.3 run`. This browser interaction has not been exercised in the qualification job. Catalog regeneration (`node tools/catalog.mjs`) is optional and reads the live registry; use a disposable checkout and review any generated changes.

## Known limits

Inside a holospace, a View is sandboxed with no way to navigate its window, so
the Open buttons work on the store's own page and under `prism-code run`, but
not yet inside the holospace shell. The index's star counts and example tallies
are the registry's report; the model decides from them, it does not re-run each
app.

## For coding agents

[AGENTS.md](AGENTS.md) holds rules R1 to R6 and the order of work.
[TEMPLATE-VERIFICATION.md](TEMPLATE-VERIFICATION.md) records this repository's
gate and planted defects. The registry's [store workflow](../.github/workflows/store.yml) verifies committed inputs on a pull request without deploying Pages.

Licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE).
