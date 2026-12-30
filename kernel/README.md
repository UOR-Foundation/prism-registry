# Prism Registry kernel

The registry's own decisions, written as a Prism application: which earlier
index snapshots the site keeps, and which app a name resolves to. The registry
builds this folder and asks it ([`src/kernel.mjs`](../src/kernel.mjs)). Every
claim is registered, specified as a scenario, and proved by Lean's kernel, all
checked by one command that runs in its own process.

From `kernel/`, with the `prism-code` version the registry pins:

```sh
npx -y prism-code@0.11.5 check
npx -y prism-code@0.11.5 build
```

`check` and `build` need no container, toolchain, workflow or server. The
folder was started from the UOR Prism template with `prism-code init`.

A Prism application is modeled in [LexLean](https://github.com/UOR-Foundation/lexlean),
proved by Lean's kernel, and built by [`prism-code`](https://www.npmjs.com/package/prism-code)
into a holo: one content-addressed archive that holds the model, the
WebAssembly guest, its view and its acceptance vectors. Anyone can check a holo
before it runs, offline, with `prism-code verify`.

## What you get

| Feature | What it means |
| --- | --- |
| **One command** | `prism-code check` is the acceptance boundary, the same on every machine. `prism-code build` also writes the app and replays every acceptance vector. |
| **Claims you can audit** | `model/` registers every claim with an honesty level, and `CONFORMANCE.md` is generated from it. A claim without a scenario, or a `build` claim whose theorems Lean does not prove, fails `check`. |
| **Proof, not tests** | A `build` claim names the theorems of the model that prove it. `check` refuses the claim unless Lean's kernel proved each, within its declared axioms, in that same run. |
| **Typed refusals** | A registered failure names the exact refusal it answers, and `build` refuses it unless an acceptance vector answered with that refusal is replayed. |
| **A bound policy** | `template.lock` binds the universal policy files by BLAKE3 label, and `check` refuses one that changed. |

## What it decides

The protocol is plain text, every number six digits:

```
keep <position> <view> <index>    -> keep | drop
name <own> <verified> <held>      -> take | pass
anything else                     -> invalid request
```

The claims are registered as `REG-01` to `REG-05` in `model/ids.toml`,
specified in `features/suites/`, proved by 8 theorems in `app/src/App.lex.tex`,
and listed in [CONFORMANCE.md](CONFORMANCE.md). `build` replays 26 acceptance
vectors. Change it in the order `AGENTS.md` sets: a row, a scenario, then the
model, its theorem and its vectors.

## Everyday commands

| Command | What it does |
| --- | --- |
| `prism-code check` | Checks the model, has Lean's kernel prove every theorem, and enforces R1 to R6 over the registers, the scenarios and `template.lock`. |
| `prism-code build` | Regenerates `CONFORMANCE.md` from `model/`, runs `check`, then writes the app under `app/.prism/build` and replays every acceptance vector. |
| `prism-code verify` | Checks a built app again: its archive, its world and its vectors. |

## For coding agents

[AGENTS.md](AGENTS.md) holds the rules R1 to R6 and the required order of work.
Read it first. Every refusal `check` reports names the rule it enforces.
The Prism skill `init` wrote is in `.claude/skills/prism` and
`.agents/skills/prism`.

This folder came from the template already Qortara-initialized; do not
re-append managed sections. The kit these files came from is pinned in
[docs/qortara-template-pin.json](docs/qortara-template-pin.json).

## Repository layout

| Path | Owner | Purpose |
| --- | --- | --- |
| `app/` | project | The Prism application: its LexLean model, the Foundation library it imports, and its project files. |
| `model/` | project | The claim, authority and ledger registers: the single source of every claim (R1). |
| `features/suites/` | project | One Gherkin scenario per registered ID (R3). |
| `CONFORMANCE.md` | generated | Written by `prism-code build`, never by hand. |
| `AGENTS.md`, `VERIFICATION.md`, `template-contract.json`, `template.lock` | universal policy | Bound by `template.lock`. Changes arrive only as a template release. |

[TEMPLATE-CONTRACT.md](TEMPLATE-CONTRACT.md) defines the inherited policy, the
`template/2` register and the lock. [VERIFICATION.md](VERIFICATION.md) defines
the acceptance boundary, and [TEMPLATE-VERIFICATION.md](TEMPLATE-VERIFICATION.md)
records the planted defects of the template this folder was started from.

Licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE).
