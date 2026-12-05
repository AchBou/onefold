import { OWNER_ID } from './config.js';
import { hexToBase64, sha256Hex } from './hashing.js';
import { getObject, putObject } from './vaultStore.js';

// The pretend S3 bucket, at "/u/demo/…" like the real CloudFront paths.
//
// - GET serves a stored file (with byte ranges, so videos can seek).
// - PUT stores a file sent to a signed upload URL. Like S3, it refuses a body whose SHA-256
//   does not match the x-amz-checksum-sha256 header. That check is what makes "the vault has
//   this file" safe enough for the apps to delete their own copy.

const BUCKET_PREFIX = `/u/${OWNER_ID}/`;

/**
 * @param {Request} request
 * @param {string} path  the path under the demo's root, e.g. "/u/demo/files/<id>.jpg"
 * @returns {Promise<Response>}
 */
export async function handleBucket(request, path) {
  if (!path.startsWith(BUCKET_PREFIX)) return new Response('Not found', { status: 404 });
  const key = decodeURIComponent(path.slice(1)); // "u/demo/files/<id>.jpg"

  if (request.method === 'PUT') {
    return storeUpload(request, key);
  }
  if (request.method === 'GET' || request.method === 'HEAD') {
    const blob = await getObject(key);
    return blob ? serveBlob(request, blob) : new Response('Not found', { status: 404 });
  }
  return new Response('Method not allowed', { status: 405 });
}

/** @param {Request} request @param {string} key */
async function storeUpload(request, key) {
  const body = await request.arrayBuffer();
  const contentType = request.headers.get('Content-Type') || 'application/octet-stream';

  const expected = request.headers.get('x-amz-checksum-sha256');
  if (expected && hexToBase64(await sha256Hex(body)) !== expected) {
    return new Response(
      '<Error><Code>BadDigest</Code><Message>The SHA256 you specified did not match the calculated checksum.</Message></Error>',
      { status: 400, headers: { 'Content-Type': 'application/xml' } }
    );
  }

  await putObject(key, new Blob([body], { type: contentType }));
  return new Response(null, { status: 200 });
}

/**
 * Answers with a stored file, or the part of it a "Range: bytes=a-b" header asks for.
 * @param {Request} request
 * @param {Blob} blob
 */
export function serveBlob(request, blob) {
  const headers = {
    'Content-Type': blob.type || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store'
  };

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') || '');
  if (!range) {
    return new Response(blob, { status: 200, headers: { ...headers, 'Content-Length': String(blob.size) } });
  }

  const start = range[1] ? Number(range[1]) : Math.max(0, blob.size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), blob.size - 1) : blob.size - 1;
  if (start > end || start >= blob.size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${blob.size}`, 'Content-Length': String(end - start + 1) }
  });
}
