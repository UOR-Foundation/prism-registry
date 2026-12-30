# Prism App Store verification

This repository instantiates the universal verification policy in
`VERIFICATION.md` for the Prism App Store, a Prism application whose model is
in `app/src/Contract.lex.tex`. One command is its whole gate:

| Command | Enforces | IDs |
| --- | --- | --- |
| `prism-code check` | LexLean checks the model; Lean's kernel proves all 8 theorems within their declared axioms (R4); R1 to R3 and R5 over `model/`, `features/suites/` and `CONFORMANCE.md`; `template.lock` over the universal policy; the design gate over `app/view/`; LexLean's lock check (R6) | `AS-01`, `AS-02`, `AS-03` |
| `prism-code build` | `CONFORMANCE.md` from the register, then `check`, then the holo, with all 21 acceptance vectors replayed: 6 listing answers, 7 order answers and 8 refused with `invalid request` | `AS-01`, `AS-02`, `AS-03` |
| `prism-code verify` | the built holo is the build of the model on disk, its identities verify, every theorem is proved again and every vector replays on a fresh instance | `AS-01`, `AS-02`, `AS-03` |

`app/view/catalog.js` is data, written by `tools/catalog.mjs` from the Prism
registry's index after checking the snapshot against the SHA-256 its pointer
names. It holds no rule: which apps are listed, and their order, are the
model's answers. What is tested, not proved: that the page asks the model for
every app and shows the order it answered.

## Planted defects

Each was applied to this repository and run with `prism-code check`, which
exited non-zero and named the code below. Restored, the same command exits 0.

| Rule | Planted defect | Refused with |
| --- | --- | --- |
| R3 | `listing` admits an app when `passed <=? total`, so an app with a failing example would be listed | `contract.theorem-unproved` for `Contract.listed_needs_every_example` (7 of 8 proved) |

## Candidate qualification evidence

The PR-only candidate qualifier uses `prism-code@0.11.3` against the committed
catalog and has no Pages publication steps. It runs `check`, `build` and
`verify`, then refuses tracked-file drift.

At candidate `40a0ded73f180e93eff0533f6a04d3f633648159`,
[hosted run 49346898492](https://github.com/UOR-Foundation/prism-app-store/actions/runs/49346898492)
(job 151857133432) proved all 8 theorems and replayed all 21 vectors.
The candidate and synthetic merge trees were identical. The following
representative negative test also ran in the isolated CI checkout:

| Rule | Planted defect | Refused with | Restored result |
| --- | --- | --- | --- |
| R1 | Append a comment to generated `CONFORMANCE.md` | `prism-code check --json`: nonzero, `contract.conformance` for `CONFORMANCE.md` | Exit zero, empty diagnostics, clean tracked tree |

This is evidence for the named revision, not a claim of browser usability,
production publication, or automatic admission of later candidates.
