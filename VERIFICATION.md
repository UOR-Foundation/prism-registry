# Repository verification

Preserve `npm test` on Node.js 22 and the existing two CI jobs: local mirror tests and the pinned Kappa integration that verifies fetched holo and index BLAKE3 identities. Do not grant secrets or network access to untrusted app builds. Scheduled indexing runs discovery, app builds and publication in separate jobs: the build job holds no secret and no write permission, and the publish job runs no build and refuses any batch that `src/batch.mjs` does not admit (`test/batch.test.mjs`). The structural check runs in the existing mirrors job; it does not certify application releases or registry publication.

Root licensing remains unresolved. The committed-document check is structural hygiene, not semantic compliance or license verification. Record actual tested revisions, check identity and outcomes; do not fabricate Qortara or publication evidence.
