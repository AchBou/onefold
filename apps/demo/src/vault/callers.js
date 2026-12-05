import { findDeviceByToken, isPhoneSession, saveDevice } from './vaultStore.js';

// Who is calling, mirroring the real vault's access lists (backend/src/auth/access.mjs):
//
// | Access    | Accepts                    | Used by                                  |
// |-----------|----------------------------|------------------------------------------|
// | WEB       | the website                | website browse, item and tag reads       |
// | PHONE     | phone sessions             | phone browse, item and tag reads         |
// | DEVICE    | paired PCs                 | delete, restore, tags, Watch, devices    |
// | UPLOADER  | paired PCs and phones      | upload signing, register, integrity      |
//
// The real website proves itself with CloudFront signed cookies after the passphrase. The
// demo website is open, so every website request counts as a visitor.

/** @typedef {{ kind: 'web' } | { kind: 'phone' } | { kind: 'device', device: import('./vaultStore.js').Device }} Caller */

export const Access = Object.freeze({
  WEB: ['web'],
  PHONE: ['phone'],
  DEVICE: ['device'],
  UPLOADER: ['device', 'phone']
});

/** @param {Request} request */
function bearerToken(request) {
  const header = request.headers.get('Authorization') || '';
  return header.startsWith('Bearer ') ? header.slice(7) : '';
}

/**
 * The caller, when it is one of the allowed kinds; otherwise null (answer 401).
 * @param {Request} request
 * @param {readonly string[]} allowed  one of the Access lists
 * @returns {Promise<Caller | null>}
 */
export async function identifyCaller(request, allowed) {
  if (allowed.includes('web')) {
    return { kind: 'web' };
  }

  const token = bearerToken(request);
  if (allowed.includes('device')) {
    const device = await findDeviceByToken(token);
    if (device) {
      await saveDevice({ ...device, lastUsedAt: new Date().toISOString() });
      return { kind: 'device', device };
    }
  }
  if (allowed.includes('phone') && await isPhoneSession(token)) {
    return { kind: 'phone' };
  }
  return null;
}
