# Documentation and architecture register

Decentralized Prism application registry. Preserve BLAKE3 identity, untrusted-mirror verification, isolated builds and deterministic indexes. Existing legacy Template markers may be recognized for historical application discovery, not as current governance requirements.

- [bin](../bin): Registry command entrypoints.
- [src](../src): Discovery, build, verification and mirror implementation.
- [test](../test): Existing end-to-end tests.
- [kernel](../kernel): The registry's own decisions as a Prism app: which snapshots the site keeps and which app a name resolves to.
- [forks.json](../forks.json): Existing discovery configuration.
- [.github/workflows/test.yml](../.github/workflows/test.yml): Local-mirror and pinned Kappa qualification.
- [.github/workflows/index.yml](../.github/workflows/index.yml): Scheduled indexing and mirror publication, as separate discover, build, publish, store and deploy jobs.
- [src/batch.mjs](../src/batch.mjs): The checks the publish job makes on what the build job hands over.
- [store](../store): The Prism App Store, a Prism app, folded in from UOR-Foundation/prism-app-store; built and published by the index workflow's `store` job.
- [src/store.mjs](../src/store.mjs): The store's layout on the Pages site and the check of the whole Pages artifact before deploy.
- [.github/workflows/store.yml](../.github/workflows/store.yml): The store's pull request admission gate.
- [kappa](../kappa): The Kappa node source, folded in from UOR-Foundation/kappa-registry; `test.yml` pins its tree and builds the node from it.
- [holo-search](../holo-search): The Holo Search app, folded in from UOR-Foundation/holo-search; no workflow here runs its gate.
- [kappa-distribution](../kappa-distribution): A distribution scaffold with no code, folded in from UOR-Foundation/kappa-distribution.
- [Governance](../GOVERNANCE.md), [maintainer evidence](../MAINTAINERS.md), and [verification](../VERIFICATION.md): authority and qualification boundaries.

## Repository implementation boundaries

- [Repository architecture and source boundaries](architecture/repository-boundaries.md).

## Embedded architecture registers

These are existing component entrypoints and retain their own local verification scope. They do not inherit root qualification.

- [holo-search/ARCHITECTURE_INDEX.md](../holo-search/ARCHITECTURE_INDEX.md)
- [kappa-distribution/ARCHITECTURE_INDEX.md](../kappa-distribution/ARCHITECTURE_INDEX.md)
- [kappa/ARCHITECTURE_INDEX.md](../kappa/ARCHITECTURE_INDEX.md)
- [kernel/ARCHITECTURE_INDEX.md](../kernel/ARCHITECTURE_INDEX.md)
- [store/ARCHITECTURE_INDEX.md](../store/ARCHITECTURE_INDEX.md)
