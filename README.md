# Prism registry

![Prism Registry: content-addressed discovery](docs/assets/readme-banner.webp)

Finding a Prism application is useful only if the reader can verify that the downloaded bytes match the application that was indexed. Prism Registry discovers candidate apps, checks their artifacts and acceptance examples, and publishes a content-addressed index across independent mirrors.

Start with the [read-only verification example](#first-read-only-check), then inspect [how apps are listed](#how-an-app-gets-listed) and the [known limits](#not-yet-done). The registry's checks do not establish that every Prism app on GitHub has been found, that an app is safe for every use, or that every mirror is currently reachable.

[![Registry tests](https://github.com/UOR-Foundation/prism-registry/actions/workflows/test.yml/badge.svg)](https://github.com/UOR-Foundation/prism-registry/actions/workflows/test.yml)

## Contents

- [First read-only check](#first-read-only-check)
- [How an app gets listed](#how-an-app-gets-listed)
- [BLAKE3 identities](#blake3-all-the-way-down)
- [Decentralized design](#decentralized-by-construction)
- [Run it](#run-it)
- [Automation](#automation)
- [Prism App Store integration](#the-prism-app-store)
- [Forks that stand in](#forks-that-stand-in)
- [Opting out](#opting-out)
- [Known limits](#not-yet-done)
- [Repositories folded in](#repositories-folded-in)
- [Architecture](docs/README.md) · [Verification](VERIFICATION.md) · [Governance](GOVERNANCE.md) · [Security](SECURITY.md)

## First read-only check

From a checkout of this repository, with Node.js 22 or later, Git and network access to GitHub and npm:

```sh
npm ci
node bin/prism-registry.mjs index --include UOR-Foundation/community --only --no-seeds --dry-run
```

The command uses the pinned package dependencies and requests one Foundation repository, without writing registry mirrors. Expect a JSON report with an `index` digest, `apps` and `rejected` counts, and `mirrors` results. At the recorded Community revision `138abaeeb69c2f01a0e100638ebdbd0889796da6`, a local pinned-source replay built and verified Q with 248 of 248 examples passing and one admitted app. The command above follows the current default branch, so the count and digest can change; inspect any rejection rather than treating discovery as proof. This replay did not qualify a live Kappa node or publication. The [integration tests](test/registry.test.mjs) exercise local mirrors; they also require network access. The package is private (not a published npm CLI). [LICENSE](LICENSE) declares the MIT or Apache-2.0 choice only for eligible Foundation-owned original root-level work; separately licensed materials retain their own terms and notices.

## How an app gets listed

1. **Found.** The registry finds the app through any of these, and the app needs none of them in particular:
   - GitHub code search for the template's marks: `template.lock` naming `UOR-Foundation/template`, `prism.project`,
     and a `prism.toml` with a `[model]` section. The workflow's own token is enough.
   - Every public repository of a known owner, checked for `prism.project` or `template.lock` at its root. This needs
     no token.
   - Pages sites serving `app.json` beside `app.holo`.
   - The `prism-app` topic, which lists an app at once.
   - The previous registry at registry.uor.foundation.
2. **Built.** The default branch is cloned, and every folder holding a `prism.toml` (the root, or up to two levels
   down) is built with the registry's own prism-code. A build runs only LexLean and Lean's kernel as WebAssembly, with
   no install step, no script of the repository's, no network and no secret. Apps that only publish a holo on Pages
   are fetched instead.
3. **Verified.** prism-code checks every content label and the seal, and replays every example. One wrong answer
   and the app is rejected, with the reason recorded.
4. **Stored.** The holo is pushed as `prism-code push` would push it, to `<mirror>/apps/<owner>/<name>`. It is tagged
   `blake3-<address>`, so `prism-code pull <mirror>/apps/<owner>/<name>@blake3:<address>` fetches and verifies it.
   On a kappa node it is also stored under its BLAKE3 address, so `GET /v2/<repo>/blobs/blake3:<address>` serves the
   exact bytes.
5. **Indexed.** The index is written to `<mirror>/index`, tagged `latest` and `blake3-<hex>`.

## BLAKE3, all the way down

Each entry carries the holo's own identities, as prism-code computes them:

| Field | What it names |
| --- | --- |
| `address` | The BLAKE3 of every byte. `build` prints it, the holospace opens it, and kappa stores the holo under it. |
| `fingerprint` | The holo's seal: the BLAKE3 of its body, held in its last 32 bytes. |
| `application` | The app's identity across rebuilds. |
| `model`, `guest`, `view` | The model, the compiled program and the page, each by its own BLAKE3. |

A reproducible build matches the same commit, compiler and inputs to the same `address`. A reader can
check a listing by independently rebuilding those inputs. In the recorded local Community Q replay, the first
build and an unchanged incremental pass returned the same index BLAKE3; the second reused the first artifact.
That demonstrates unchanged-input reuse, not two independent clean rebuilds or live mirror agreement.

## Decentralized by construction

- **Deterministic index.** The index holds only what the apps' bytes decide: canonical JSON, sorted, with no clock.
  Two honest runs over the same apps write identical bytes. Stars, rejections and timings go in a separate
  `signals` document that is never hashed into the index.
- **Anyone can run it.** Run the indexer against your own kappa node; it converges on the same index BLAKE3.
- **Self-healing.** A mirror missing a holo gets it from another mirror, checked by its BLAKE3 before it is written.
- **Incremental.** An app whose default branch has not moved is not rebuilt.
- **Untrusted mirrors.** `read` fetches the index from every mirror, refuses any whose digests do not match, and
  reports how many agree.

## Skills

Skills that their publisher made public are listed too, from publishers named on the command line only
(`--skills-from owner/name[@branch]`, or `PRISM_SKILL_SOURCES`); nothing is searched for. A publisher's repository holds
`skills/index.json` (`hologram.skills-index/1`, a list of BLAKE3 labels) and `skills/<hex>.lex.tex`, one canonical
LexLean skill module per label. A skill is listed only when its bytes are the label it is listed under and it is a
`hologram.skill/1` module. The skills index (`prism/skills-index/1`) is a document of its own, canonical JSON, sorted,
with no clock, written to each mirror as `skills`; each text is stored under `skills/<owner>/<name>` by its BLAKE3. It
is never part of the app index or its BLAKE3, and a run with no skill sources writes nothing new.

A listed skill is only checked for integrity here: its bytes are its label, and it is a skill module. The registry does
not judge what a skill does. A device that takes one admits it again with its own rules and runs each of its calls
through its own checks and grants.

## Run it

Node.js 22 or later.

```sh
npm ci
node bin/prism-registry.mjs check UOR-Foundation/community              # build and verify one repository, as the registry would
node bin/prism-registry.mjs index --mirror dir://./mirror --dry-run      # discover, build and verify everything; write nothing
node bin/prism-registry.mjs index --mirror https://kappa.example.org/prism --mirror ghcr.io/<owner>/prism-registry
node bin/prism-registry.mjs read  --mirror https://kappa.example.org/prism --store
node bin/prism-registry.mjs site  --mirror ghcr.io/<owner>/prism-registry --out site --base https://<owner>.github.io/prism-registry
# the same index run in three steps, as the scheduled workflow runs it on three runners:
node bin/prism-registry.mjs discover --out candidates.json                  # prints the file's SHA-256
node bin/prism-registry.mjs build    --candidates candidates.json --emit batch   # no token; reads the mirrors, writes none
node bin/prism-registry.mjs publish  --candidates candidates.json --sha256 <hex> --from batch   # checks the batch, writes every mirror
npm test                                                                # end to end on two local mirrors
```

The rest of the configuration comes from the environment:

| Variable | What it does |
| --- | --- |
| `PRISM_MIRRORS` | Mirrors, comma separated. |
| `PRISM_MIRROR_TOKENS` | Static bearer tokens for kappa nodes, as JSON from host to token. |
| `GITHUB_TOKEN` | Used for GitHub's API and `ghcr.io`. |
| `PRISM_DISCOVERY_TOKEN` | Optional. Used for GitHub's API and code search in place of `GITHUB_TOKEN`. |

No token is ever given to a build. The `build` command refuses to run while any of these token variables is set;
`PRISM_MIRRORS` holds no token and is allowed.

## Automation

- **`.github/workflows/index.yml`** runs every 15 minutes, as five jobs on five runners. `discover` finds the
  candidates. `build` builds and verifies every app with no secret and no write permission. `publish`, in the
  `registry-publish` environment, checks what the build job handed over (`src/batch.mjs`) and runs no build. It
  always writes `ghcr.io/<owner>/prism-registry`, using `GITHUB_TOKEN`, so there is no secret to create. It also
  writes every kappa node in the repository variable `KAPPA_MIRRORS`, using the tokens in the secret
  `KAPPA_MIRROR_TOKENS`, and writes the static mirror. `store` builds the Prism App Store into that mirror (see
  below), with no secret and no write permission, and checks the whole Pages artifact. `deploy` publishes it and
  builds nothing. If the store job fails, nothing is deployed and the site already live stays as it is.
- **`.github/workflows/test.yml`** runs the end-to-end tests. It also builds a kappa node from
  the pinned [Kappa source tree](kappa/), indexes an app into it twice, checks that the index BLAKE3 is
  unchanged, and fetches the holo back by its BLAKE3 address.
- **`.github/workflows/store.yml`** is the store's admission gate on a pull request that changes it: the committed
  store must check, build and verify with its pinned prism-code, leave no drift, and refuse a planted drift in its
  generated `CONFORMANCE.md`.

## The Prism App Store

The store's source is [`store/`](store/), folded in from UOR-Foundation/prism-app-store with its history. It is
published at <https://uor-foundation.github.io/prism-registry/store/>, on this site, beside the index it lists.

On every index run the `store` job:

1. carries the published store unchanged, each file checked against the SHA-256 in `store/manifest.json`, when the
   index this run published and the `store/` tree are the ones it was built from; otherwise
2. restores the covers the published store carries, writes the catalog from the index the `publish` job has just
   written (`store/tools/catalog.mjs --pointer`, which checks the snapshot against its pointer's SHA-256 as it does
   over the network), and checks, builds and verifies the store with its pinned `prism-code@0.11.3`;
3. lays it out at `store/` (`node bin/prism-registry.mjs store-site`): the page redirects into the holospace and
   names the holo by its address, `holo/<blake3>.holo`. Up to eight holos that earlier pages named are carried,
   each checked against its address, including the one the store's old address last served, so a page cached
   before a deploy still finds its bytes;
4. checks the whole artifact (`pages-check`): the pointer, snapshot and canonical index, every holo against its
   name, the store written from this very index, and every store file against its manifest.

The store's old address, <https://uor-foundation.github.io/prism-app-store/>, redirects to the address above. Its
source repository moved to the archive organization and no longer serves that address, so the redirect page is
kept in [uor-foundation.github.io](https://github.com/UOR-Foundation/uor-foundation.github.io/tree/main/prism-app-store).
Inside this registry the store is discovered from `store/` like the kernel is from `kernel/`
(`apps/uor-foundation/prism-registry/store`); the name `uor-foundation/prism-registry` stays with the kernel,
which comes first in the index.

## Forks that stand in

`forks.json` names a fork, the branch on it that builds, and the repository it stands in for. The registry builds
that branch like any other app and lists it in that repository's place, so an app runs in the holospace before its
owner has merged the change that makes it publish a holo. Once the owner's repository builds the app from its own source, the
fork's entry is dropped on the next run. Until then, the fork's entry also replaces a holo the owner's Pages site
serves, since replacing that is what the fork is for.

## Opting out

Add this to the app's `prism.toml`, and the registry leaves that project out:

```toml
[registry]
index = false
```

## Not yet done

- **Reader proofs.** `read` checks digests and agreement. It does not yet verify kappa's signed namespace roots or
  inclusion proofs.
- **ghcr.io visibility.** A package created by Actions may start private on `ghcr.io`. Make
  `prism-registry/index` public once, so readers need no token. The Pages mirror is public either way.
- **Older apps.** An app whose source predates the current template, and so does not build with prism-code 0.11, is
  listed only if its Pages site serves its holo.
- **Kept rejections.** When an unchanged repository is skipped, its earlier rejections are not carried into the new
  signals.

## Repositories folded in

Use the local folder for current work. The archive preserves the original repository at the time of migration.

| Current folder | Archived source | Source commit | Notes |
| --- | --- | --- | --- |
| [`kappa-distribution/`](kappa-distribution/) | [kappa-distribution](https://github.com/The-UOR-Foundation-Archive/kappa-distribution) | `4cb244dde08d` | A distribution scaffold with no code yet. It has an MIT licence file. Its workflow under `kappa-distribution/.github/` doesn't run from a subfolder. |
| [`holo-search/`](holo-search/) | [holo-search](https://github.com/The-UOR-Foundation-Archive/holo-search) | `271fa77cfd03` | The holo-search Prism app (search over registry listings). Its MIT and Apache-2.0 licence files come with it. Its PrismPM build, deploy and Pages workflows under `holo-search/.github/` don't run from a subfolder. |
| [`store/`](store/) | [prism-app-store](https://github.com/The-UOR-Foundation-Archive/prism-app-store) | `07a64b452d07` | The Prism App Store, a Prism app. Its MIT and Apache-2.0 licence files come with it. Its two workflows are replaced by the `store` job in `index.yml` and by `store.yml`. |
| [`kappa/`](kappa/) | [kappa-registry](https://github.com/The-UOR-Foundation-Archive/kappa-registry) | `7661b6e8fcaa` | The Kappa node source, imported with its history. It has an MIT licence file; its `Cargo.toml` and README say MIT OR Apache-2.0. Its workflow under `kappa/.github/` doesn't run from a subfolder; `test.yml` builds the node from this folder. |
