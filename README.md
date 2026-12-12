# Prism registry

A decentralized registry of every Prism app, addressed by BLAKE3 and kept in kappa.

Every app made with `npx prism-code@latest init` is found on GitHub, built from source with a pinned prism-code,
verified, and has every acceptance example replayed. Then it is written to every mirror: kappa nodes, `ghcr.io`, and
a static copy on GitHub Pages. Nothing in the app's repository has to change, and no server has to run. A scheduled
GitHub Action does all of it every 15 minutes.

No mirror is trusted. Every app is named by the BLAKE3 of its bytes, and the index by the BLAKE3 of its canonical
JSON. A reader checks both, and mirrors agree exactly when their index hashes are equal.

## How an app gets listed

1. **Found.** The registry finds the app through any of these, and the app needs none of them in particular:
   - GitHub code search for the template's marks: `template.lock` naming `UOR-Foundation/template`, `prism.project`,
     and a `prism.toml` with a `[model]` section. The workflow's own token is enough.
   - Every public repository of a known owner, checked for the same marks. This needs no token.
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

Builds are reproducible. The same commit built with the same prism-code gives the same `address`. Casino built from
two clean clones, and the author's own local build, all gave `blake3:e7f46df8…`. So anyone can confirm a listing by
rebuilding it.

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
node bin/prism-registry.mjs check humuhumu33/Casino                       # build and verify one app, as the registry would
node bin/prism-registry.mjs index --mirror dir://./mirror --dry-run      # discover, build and verify everything; write nothing
node bin/prism-registry.mjs index --mirror https://kappa.example.org/prism --mirror ghcr.io/<owner>/prism-registry
node bin/prism-registry.mjs read  --mirror https://kappa.example.org/prism --store
node bin/prism-registry.mjs site  --mirror ghcr.io/<owner>/prism-registry --out site --base https://<owner>.github.io/prism-registry
npm test                                                                # end to end on two local mirrors
```

The rest of the configuration comes from the environment:

| Variable | What it does |
| --- | --- |
| `PRISM_MIRRORS` | Mirrors, comma separated. |
| `PRISM_MIRROR_TOKENS` | Static bearer tokens for kappa nodes, as JSON from host to token. |
| `GITHUB_TOKEN` | Used for GitHub's API and `ghcr.io`. |
| `PRISM_DISCOVERY_TOKEN` | A token that lets code search reach owners the registry has never seen. |

No token is ever given to a build.

## Automation

- **`.github/workflows/index.yml`** runs every 15 minutes. It always writes `ghcr.io/<owner>/prism-registry`,
  using `GITHUB_TOKEN`, so there is no secret to create. It also writes every kappa node in the repository variable
  `KAPPA_MIRRORS`, using the tokens in the secret `KAPPA_MIRROR_TOKENS`. Then it publishes the static mirror to Pages.
- **`.github/workflows/test.yml`** runs the end-to-end tests. It also builds a kappa node from
  UOR-Foundation/kappa-registry at a pinned commit, indexes an app into it twice, checks that the index BLAKE3 is
  unchanged, and fetches the holo back by its BLAKE3 address.

## The Prism App Store

The static mirror serves `index/current.json` in the exact shape registry.uor.foundation serves
(`prism/index-pointer/2`). So the store's `tools/catalog.mjs` reads this registry by changing one URL:

```diff
-const POINTER = "https://registry.uor.foundation/index/current.json";
+const POINTER = "https://<owner>.github.io/prism-registry/index/current.json";
```

Checked locally: the store's unchanged `catalog.mjs` read this pointer and listed Casino, with 122 of 122 examples
and its holo served from `holo/<address>.holo`.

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
