// Reading the vault address a person types on first launch. Plain functions with no Svelte
// or Capacitor code, so they are unit tested (tests/vaultUrl.test.mjs). The desktop app has
// the same file (apps/desktop/src/lib/vault/vaultUrl.js); keep the two alike.
//
// People copy the address from many places: "vault.example.com", the "Your vault" line that
// `npm run deploy` prints, or a browser tab on /browse. All of these mean the same vault, so
// only the origin (scheme + host + port) is kept. The API is always at <origin>/api and
// logins at <origin>/auth.

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * @param {string} input  what the person typed
 * @returns {{ ok: true, origin: string } | { ok: false, reason: string }}
 */
export function parseVaultAddress(input) {
  const text = String(input ?? '').trim();
  if (!text) {
    return { ok: false, reason: 'Type the address of your vault.' };
  }

  // "vault.example.com" means https://vault.example.com.
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;

  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: 'That does not look like a web address.' };
  }

  const isLocal = LOCAL_HOSTS.includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal)) {
    return { ok: false, reason: 'Use an https:// address. The vault only answers over a secure connection.' };
  }
  if (!url.hostname.includes('.') && !isLocal) {
    return { ok: false, reason: 'That address is missing its ending, like ".com" or ".cloudfront.net".' };
  }

  return { ok: true, origin: url.origin };
}

/**
 * What the vault's "who are you?" answer (GET /auth/vault) means for this app.
 * @param {unknown} answer  the JSON answer, or null when it was not JSON
 * @param {number} supportedVersion  the newest vault API this app understands
 * @returns {{ ok: true } | { ok: false, reason: 'not-a-vault' | 'too-new' }}
 */
export function judgeVaultAnswer(answer, supportedVersion) {
  const info = /** @type {{ service?: unknown, apiVersion?: unknown } | null} */ (answer);
  if (!info || info.service !== 'onefold') {
    return { ok: false, reason: 'not-a-vault' };
  }
  if (typeof info.apiVersion === 'number' && info.apiVersion > supportedVersion) {
    return { ok: false, reason: 'too-new' };
  }
  return { ok: true };
}

/**
 * "vault.example.com" from "https://vault.example.com", for showing to the person.
 * @param {string} origin
 */
export function hostOf(origin) {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}
