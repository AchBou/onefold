import crypto from 'node:crypto';
import { secureEquals, sha256Hex } from '../auth/secure-compare.mjs';

// Device tokens.
//
// A paired device (today: the desktop app) proves who it is with a long-lived token:
//
//     ofd_<deviceId>.<secret>
//
// - "ofd_" marks it as an Onefold device token, so it is never confused with a phone session.
// - deviceId says which device row to look up.
// - secret is 32 random bytes. The server only stores its SHA-256 hash, so a leaked copy
//   of the table cannot be used to sign in.
//
// Each device has its own token, so one lost laptop can be signed out without touching the
// others (see device-repository.mjs and the DELETE /api/devices/{deviceId} route).

const PREFIX = 'ofd_';
const DEVICE_ID_PATTERN = /^[a-f0-9]{16}$/;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/; // 32 bytes in base64url

/** True when a string looks like a device token (cheap check, no lookup). */
export function isDeviceToken(token) {
  return typeof token === 'string' && token.startsWith(PREFIX);
}

/**
 * Makes a new device id and token. The caller saves `secretHash` and hands `token` to the
 * device once. The token cannot be shown again later.
 */
export function createDeviceToken() {
  const deviceId = crypto.randomBytes(8).toString('hex');
  const secret = crypto.randomBytes(32).toString('base64url');

  return {
    deviceId,
    token: `${PREFIX}${deviceId}.${secret}`,
    secretHash: sha256Hex(secret)
  };
}

/** Splits a token into { deviceId, secret }, or returns null when it is malformed. */
export function parseDeviceToken(token) {
  if (!isDeviceToken(token)) {
    return null;
  }

  const [deviceId, secret] = token.slice(PREFIX.length).split('.');
  if (!DEVICE_ID_PATTERN.test(deviceId || '') || !SECRET_PATTERN.test(secret || '')) {
    return null;
  }

  return { deviceId, secret };
}

/** True when `secret` hashes to the hash stored for the device. */
export function secretMatches(secret, storedHash) {
  return secureEquals(sha256Hex(secret), storedHash);
}
