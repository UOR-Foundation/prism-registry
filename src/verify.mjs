// Verifying a holo, as prism-code judges it: every content label matches its bytes, the footer is the BLAKE3 of
// the body, and every acceptance example the holo carries replays with the answer it states.
// prism-code 0.11 reads both containers: the older `HOLO` and the current `UORC`.
import { loadArchive, parseArchive, resolveArchive } from 'prism-code';
import { blake3Hex } from './util.mjs';

const text = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** The holo's identities and verdict, or a thrown reason. */
export async function verifyHolo(bytes) {
  if (bytes.length < 64) throw new Error('too short to be a holo');
  const magic = Buffer.from(bytes.subarray(0, 4)).toString('latin1');
  // prism-code checks the seal (the footer) and every content label as the holo's own format defines them.
  const app = await loadArchive(bytes);
  if (!app.identities?.verified) throw new Error('a content label differs from its bytes');
  const footer = app.identities.archiveFingerprint ?? app.identities.footer ?? Buffer.from(bytes.subarray(bytes.length - 32)).toString('hex');
  const result = await app.acceptance();
  if (!result.total) throw new Error('the holo carries no acceptance examples');
  if (result.passed !== result.total) throw new Error(`${result.total - result.passed} of ${result.total} examples gave a wrong answer`);
  const { modelDocument } = resolveArchive(parseArchive(bytes));
  const application = modelDocument?.application ?? {};
  const ids = app.identities;
  return {
    // The address: the BLAKE3 of every byte. prism-code's build prints it, the holospace opens it, and kappa
    // stores the holo under it (push sends it as the blob's second address).
    address: ids.archiveKappa ?? `blake3:${blake3Hex(bytes)}`,
    // The fingerprint: the footer, the BLAKE3 of the body. `prism-code pull <repo>@blake3:<fingerprint>` resolves it.
    fingerprint: `blake3:${footer}`,
    application: ids.applicationKappa ?? null,
    model: ids.modelKappa ?? null,
    guest: ids.guestKappa ?? null,
    view: ids.viewKappa ?? null,
    container: magic,
    bytes: bytes.length,
    name: text(app.name || application.name, 80) || 'Prism app',
    description: text(application.cargo_description, 600),
    examples: { passed: result.passed, total: result.total },
  };
}
