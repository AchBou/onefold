import crypto from 'node:crypto';
import { getAppSecret } from '../config/app-secrets.mjs';
import { getMobileReadTokenTtlSeconds } from '../config/env.mjs';
import { DEFAULT_OWNER_ID, isValidOwnerId } from '../config/owners.mjs';
import { secureEquals } from './secure-compare.mjs';

// Phone sessions.
//
// After the passphrase login, the phone gets a short-lived token (one hour by default):
//
//     <payload>.<signature>
//
// - payload:   base64url JSON such as {"aud":"mobile-read","sub":"owner","exp":1767225600}
//              (sub is the owner the session belongs to, see config/owners.mjs)
// - signature: HMAC-SHA256 of the payload with the `mobileReadTokenSecret`
//
// The server keeps no list of sessions. A token is valid when its signature matches and it
// has not expired. Changing the secret signs everyone out.

const AUDIENCE = 'mobile-read';

function nowInSeconds() {
  return Math.floor(Date.now() / 1000);
}

async function sign(payload) {
  const secret = await getAppSecret('mobileReadTokenSecret');
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

/**
 * Creates a new phone session token for an owner. Returns { token, expiresAt } (expiresAt in
 * seconds).
 */
export async function issueMobileReadToken(ownerId = DEFAULT_OWNER_ID) {
  const expiresAt = nowInSeconds() + getMobileReadTokenTtlSeconds();
  const payload = Buffer.from(JSON.stringify({ aud: AUDIENCE, sub: ownerId, exp: expiresAt })).toString('base64url');
  const signature = await sign(payload);

  return { token: `${payload}.${signature}`, expiresAt };
}

/** Checks a phone session token. Returns its payload when valid, otherwise null. */
export async function verifyMobileReadToken(token) {
  if (typeof token !== 'string' || token.length === 0) {
    return null;
  }

  const [payloadPart, signaturePart] = token.split('.');
  if (!payloadPart || !signaturePart) {
    return null;
  }

  // 1. The signature must match, otherwise someone made the token up.
  if (!secureEquals(signaturePart, await sign(payloadPart))) {
    return null;
  }

  // 2. The payload must be ours and not expired.
  try {
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    const isOurs = payload?.aud === AUDIENCE && Number.isInteger(payload?.exp) && isValidOwnerId(payload?.sub);
    const isExpired = payload?.exp <= nowInSeconds();
    return isOurs && !isExpired ? payload : null;
  } catch {
    return null;
  }
}
