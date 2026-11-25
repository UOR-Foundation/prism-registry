// Mirrors: every place the registry is written to and read from. Each is an OCI Distribution registry (a kappa
// node, ghcr.io, any other) or a local OCI layout (dir://). Nothing in a mirror is trusted: every holo is checked by
// its own BLAKE3 and verdict, and the index by its BLAKE3, so a reader may use whichever mirror answers.
//
// All I/O goes through prism-code's own OCI client (`prism-code/node`), so holos are stored exactly as
// `prism-code push` stores them: a manifest that is a pure function of the bytes, a `blake3-<fingerprint>` tag that
// `prism-code pull <repo>@blake3:<fingerprint>` resolves, and on a kappa node the holo's BLAKE3 address as the blob's
// second name (`?also=`), so `GET /v2/<repo>/blobs/blake3:<address>` serves the exact bytes.
import { createHash } from 'node:crypto';
import { experimental_push, openEndpoint, parseReference } from 'prism-code/node';
import { blake3Of } from './util.mjs';

const MANIFEST_MEDIA_TYPE = 'application/vnd.oci.image.manifest.v1+json';
const EMPTY = { mediaType: 'application/vnd.oci.empty.v1+json', digest: 'sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a', size: 2, data: 'e30=' };
const EMPTY_BYTES = new Uint8Array([0x7b, 0x7d]);
export const BLAKE3_ANNOTATION = 'foundation.uor.prism.digest.blake3';
export const INDEX_TYPE = 'application/vnd.uor.prism.index.v1+json';
export const SIGNALS_TYPE = 'application/vnd.uor.prism.signals.v1+json';

const sha256 = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const encoder = new TextEncoder();

/**
 * A mirror from its spelling:
 *   ghcr.io/<owner>/<name>          a registry over https, repositories under <owner>/<name>/
 *   https://<host>[/<prefix>]       a registry (a kappa node) over https
 *   http://127.0.0.1:5000[/prefix]  a registry over plain http (loopback, or a test)
 *   dir://<path>                    a local OCI layout per repository, under <path>/
 * A token for a registry that takes a static bearer token (a kappa node) comes from `tokens[host]`.
 */
export function parseMirror(spec, tokens = {}) {
  if (spec.startsWith('dir://')) return { spec, kind: 'store', base: spec.slice('dir://'.length).replace(/\/+$/, '') };
  const url = /^https?:\/\//.test(spec) ? new URL(spec) : new URL(`https://${spec}`);
  const host = url.host;
  const prefix = url.pathname.replace(/^\/+|\/+$/g, '');
  const plainHttp = url.protocol === 'http:';
  const token = tokens[host] ?? null;
  // A kappa node's token is a static bearer token: sent on every request to its own origin, and nowhere else.
  const fetchWith = token
    ? (input, init = {}) => {
      const target = new URL(typeof input === 'string' ? input : input.url);
      const headers = new Headers(init.headers ?? {});
      if (target.host === host && !headers.has('authorization')) headers.set('authorization', `Bearer ${token}`);
      return fetch(input, { ...init, headers });
    }
    : undefined;
  return { spec, kind: 'registry', host, prefix, plainHttp, fetch: fetchWith, public: `${url.protocol}//${host}` };
}

const repositoryName = (mirror, path) => [mirror.prefix, path].filter(Boolean).join('/').toLowerCase();

/** The reference text for a repository path (`apps/<owner>/<name>`, `index`) and a tag. */
export function referenceOf(mirror, path, tag = 'latest') {
  if (mirror.kind === 'store') return `dir://${mirror.base}/${path.toLowerCase()}:${tag}`;
  return `${mirror.host}/${repositoryName(mirror, path)}:${tag}`;
}

const options = (mirror) => (mirror.kind === 'store' ? {} : { plainHttp: mirror.plainHttp, fetch: mirror.fetch });
const endpoint = (mirror, path) => openEndpoint(parseReference(referenceOf(mirror, path)), options(mirror));

/** Whether a mirror stores blobs under BLAKE3 digests natively (a kappa node; ghcr.io refuses them). */
export const takesBlake3 = (mirror) => mirror.kind === 'registry' && mirror.host !== 'ghcr.io';

const blake3Url = (mirror, path, address) => `${mirror.public}/v2/${repositoryName(mirror, path)}/blobs/${address}`;

/**
 * Store bytes under their BLAKE3 digest with kappa's one-step PUT, which kappa checks against the bytes. prism-code
 * uploads in two steps and sends the BLAKE3 as `?also=` on the second; kappa honors `also` only on the one-step
 * PUT, so the BLAKE3 copy is written here directly.
 */
export async function putBlake3(mirror, path, bytes, address) {
  if (!takesBlake3(mirror)) return false;
  const send = mirror.fetch ?? fetch;
  const head = await send(blake3Url(mirror, path, address), { method: 'HEAD' });
  if (head.ok) return false;
  const put = await send(blake3Url(mirror, path, address), { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: bytes });
  if (put.status !== 201 && put.status !== 200) throw new Error(`${mirror.host} refused ${address} (${put.status}): ${(await put.text()).slice(0, 200)}`);
  return true;
}

/** Whether a kappa mirror serves a holo by its BLAKE3 address (true for mirrors that cannot). */
export async function hasBlake3(mirror, path, address) {
  if (!takesBlake3(mirror)) return true;
  const response = await (mirror.fetch ?? fetch)(blake3Url(mirror, path, address), { method: 'HEAD' }).catch(() => null);
  return Boolean(response?.ok);
}

/** The tag naming a holo by its address, the BLAKE3 of all its bytes. `pull <repo>@blake3:<address>` resolves it. */
export const addressTag = (address) => `blake3-${address.slice('blake3:'.length)}`;

/**
 * Push a holo, as `prism-code push` would, with its attestations, and tag it by its address too. prism-code
 * tags a holo by its fingerprint where its format has one; the address tag names every format the same way.
 */
export async function pushHolo(mirror, path, bytes, address) {
  const result = await experimental_push(bytes, referenceOf(mirror, path), options(mirror));
  const to = endpoint(mirror, path);
  const { bytes: manifestBytes } = await to.getManifest(result.digest);
  await to.tagManifest(addressTag(address), manifestBytes);
  await putBlake3(mirror, path, bytes, address);
  return { digest: result.digest, layer: result.layer?.digest ?? null };
}

/** The holo a mirror holds under an address, checked against it; null when it holds none. */
export async function holoAt(mirror, path, address) {
  try {
    const from = endpoint(mirror, path);
    const { bytes: manifestBytes } = await from.getManifest(addressTag(address));
    const layer = JSON.parse(new TextDecoder().decode(manifestBytes)).layers?.[0];
    const bytes = await from.getBlob(layer.digest, layer.size);
    return blake3Of(bytes) === address ? bytes : null;
  } catch {
    return null;
  }
}

/** Whether a mirror holds a holo under an address (without fetching it). */
export async function hasHolo(mirror, path, address) {
  try {
    await endpoint(mirror, path).getManifest(addressTag(address));
    return true;
  } catch {
    return false;
  }
}

/** A JSON document as an OCI artifact whose manifest depends only on the bytes, tagged `tag` and `blake3-<hex>`. */
export async function artifactOf(value, mediaType, title) {
  const bytes = value instanceof Uint8Array ? value : encoder.encode(JSON.stringify(value));
  const blake3 = blake3Of(bytes);
  const layer = { mediaType, digest: sha256(bytes), size: bytes.length, annotations: { [BLAKE3_ANNOTATION]: blake3 } };
  const manifest = { schemaVersion: 2, mediaType: MANIFEST_MEDIA_TYPE, artifactType: mediaType, config: EMPTY, layers: [layer], annotations: { 'org.opencontainers.image.created': '1970-01-01T00:00:00Z', 'org.opencontainers.image.title': title, [BLAKE3_ANNOTATION]: blake3 } };
  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  return { bytes, blake3, layer, manifestBytes, digest: sha256(manifestBytes) };
}

/** Publish an artifact made by `artifactOf`. */
export async function publishArtifact(mirror, path, artifact, tags = ['latest']) {
  const to = endpoint(mirror, path);
  await to.putBlob(EMPTY.digest, EMPTY_BYTES);
  await to.putBlob(artifact.layer.digest, artifact.bytes, { also: artifact.blake3 });
  await to.putManifest(artifact.digest, artifact.manifestBytes);
  for (const tag of [...tags, `blake3-${artifact.blake3.slice('blake3:'.length)}`]) await to.tagManifest(tag, artifact.manifestBytes);
  await putBlake3(mirror, path, artifact.bytes, artifact.blake3);
  return artifact.digest;
}

/** Read an artifact by tag, checking the manifest's sha256, the layer's sha256 and the layer's BLAKE3. */
export async function readArtifact(mirror, path, tag = 'latest') {
  const from = endpoint(mirror, path);
  const { bytes: manifestBytes, digest } = await from.getManifest(tag);
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
  const layer = manifest.layers?.[0];
  if (!layer) throw new Error(`${referenceOf(mirror, path, tag)} has no layer`);
  const bytes = await from.getBlob(layer.digest, layer.size);
  const blake3 = blake3Of(bytes);
  const claimed = layer.annotations?.[BLAKE3_ANNOTATION];
  if (claimed && claimed !== blake3) throw new Error(`${referenceOf(mirror, path, tag)} claims ${claimed}, its bytes are ${blake3}`);
  return { bytes, blake3, digest, mediaType: layer.mediaType };
}

/** Where a browser can fetch a holo's bytes from this mirror, when it can: a kappa node by the holo's BLAKE3. */
export function holoUrl(mirror, path, address) {
  if (mirror.kind !== 'registry' || mirror.host === 'ghcr.io') return null;
  return `${mirror.public}/v2/${repositoryName(mirror, path)}/blobs/${address}`;
}
