import crypto from 'node:crypto';

/**
 * Compares two secrets without leaking how many characters matched.
 *
 * A plain `a === b` stops at the first different character, so an attacker could measure
 * response times to guess a secret one character at a time. `timingSafeEqual` always looks
 * at every byte.
 */
export function secureEquals(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') {
    return false;
  }

  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

/** SHA-256 of a string, as hex. Used to store secrets without storing the secrets themselves. */
export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
