// SHA-256 helpers. A vault item's id is the SHA-256 of its file in hex; S3's checksum header
// carries the same digest in base64.

/** @param {ArrayBuffer | Uint8Array | Blob} data @returns {Promise<string>} lowercase hex */
export async function sha256Hex(data) {
  const buffer = data instanceof Blob ? await data.arrayBuffer() : data;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** "ab01…" → base64 of those bytes, as S3's x-amz-checksum-sha256 expects. @param {string} hex */
export function hexToBase64(hex) {
  let binary = '';
  for (let i = 0; i < hex.length; i += 2) {
    binary += String.fromCharCode(Number.parseInt(hex.slice(i, i + 2), 16));
  }
  return btoa(binary);
}

/** True for a 64-character lowercase hex string, the shape of every item id. @param {unknown} value */
export function isItemId(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}
