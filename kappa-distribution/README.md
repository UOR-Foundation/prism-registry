![Kappa Distribution project banner](assets/readme-banner.webp)

# Kappa Distribution

This scaffold now lives in [UOR-Foundation/prism-registry](https://github.com/UOR-Foundation/prism-registry) under `kappa-distribution/`. The original repository is [archived](https://github.com/The-UOR-Foundation-Archive/kappa-distribution).

**Status: repository scaffold only.** A distribution component needs a defined way to package and deliver artifacts before users can rely on it. Kappa Distribution is the prospective project for that work; no distribution implementation, package manifest, release artifacts, or executable product tests are established.

Start with the [scope](#status) and [first action](#first-action) below. There is no install command or runnable interface yet.

## Contents

- [Status](#status)
- [Repository contents](#repository-contents)
- [First action](#first-action)
- [Evidence and limitations](#evidence-and-limitations)
- [Contributing and license](#contributing-and-license)

## Status

The repository name identifies a prospective distribution component. Its behavior, intended targets, compatibility, and delivery status are not established by checked-in evidence. This README is an orientation point, not a claim that a Kappa distribution exists.

## Repository contents

- [README.md](README.md): reader entry point and project status.
- [docs/README.md](docs/README.md): documentation and architecture register.
- [assets/](assets/): approved project banner pair and historical placeholder.
- [VERIFICATION.md](VERIFICATION.md): structural hygiene and current qualification boundaries.
- [LICENSE](LICENSE): existing MIT license.

The `repository-baseline.yml` workflow under `.github/` came with the original repository. It checked committed documentation and changed whitespace, and doesn't run from a subfolder. No workflow checks this folder now.

## First action

1. Review the [folder](https://github.com/UOR-Foundation/prism-registry/tree/main/kappa-distribution).
2. Read the [architecture register](docs/README.md) and [verification boundaries](VERIFICATION.md).
3. Review [open issues](https://github.com/UOR-Foundation/prism-registry/issues) before proposing implementation scope.

A successful first pass identifies what is present, what is missing, and where to propose the first implementable distribution capability. No installation is necessary. A runnable quick start requires an implemented interface and actual test evidence.

## Evidence and limitations

**Not established:** supported platforms, package format, API, version, security posture, conformance, release process, and support channel. The previous README described a snapshot without a license; the current tree includes the MIT license. No implementation or executable product acceptance gate exists in the inspected snapshot.

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md), [GOVERNANCE.md](GOVERNANCE.md), [SECURITY.md](SECURITY.md), and the [MIT license](LICENSE).
