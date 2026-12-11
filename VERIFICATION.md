# Repository verification

Preserve `npm test` on Node.js 22 and the existing two CI jobs: local mirror tests and the pinned Kappa integration that verifies fetched holo and index BLAKE3 identities. Do not grant secrets or network access to untrusted app builds. Scheduled indexing and publication retain their existing workflow and authorization. The structural check runs in the existing mirrors job; it does not certify application releases or registry publication.

Root licensing remains unresolved. The committed-document check is structural hygiene, not semantic compliance or license verification. Record actual tested revisions, check identity and outcomes; do not fabricate Qortara or publication evidence.
