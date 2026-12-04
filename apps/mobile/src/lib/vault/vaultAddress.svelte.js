import { mobilePrivateConfig } from '$lib/generated/privateConfig.js';
import { hostOf, judgeVaultAnswer, parseVaultAddress } from './vaultUrl.js';

// Which vault this phone talks to.
//
// The address is asked for on first launch (VaultAddressGate.svelte) and kept in the app's
// local storage, so one build of the app works with anyone's vault. A build may still carry
// an address from the optional mobile.private.json; it is only used until one is saved here.
//
// Every request URL is built here (buildApiUrl, buildAuthUrl), so the rest of the app never
// deals with the address itself.

const STORAGE_KEY = 'onefold-vault-address-v1';

/** The newest vault API this app understands (see GET /auth/vault). */
const SUPPORTED_API_VERSION = 1;

/** The address built into the app from mobile.private.json; '' when there is none. */
function addressFromBuild() {
  const parsed = parseVaultAddress(mobilePrivateConfig.apiBaseUrl || '');
  return parsed.ok ? parsed.origin : '';
}

function readSavedAddress() {
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return ''; // storage blocked: ask again next time
  }
}

/** The current vault. Read it anywhere; change it only through the functions below. */
export const vaultAddress = $state({
  /** e.g. "https://vault.example.com"; '' until the person has given one */
  origin: readSavedAddress() || addressFromBuild()
});

/** "vault.example.com", for showing to the person. */
export function vaultHost() {
  return hostOf(vaultAddress.origin);
}

/** @param {string} origin  an origin from parseVaultAddress */
export function saveVaultAddress(origin) {
  vaultAddress.origin = origin;
  localStorage.setItem(STORAGE_KEY, origin);
}

/**
 * Forgets the address, which brings back the first screen. An address built into the app
 * is forgotten too, so the person can really pick another vault.
 */
export function forgetVaultAddress() {
  vaultAddress.origin = '';
  localStorage.removeItem(STORAGE_KEY);
}

// --- Building request URLs ---------------------------------------------------------------

function requireOrigin() {
  if (!vaultAddress.origin) {
    throw new Error('No vault address yet.');
  }
  return vaultAddress.origin;
}

/** Adds a leading "/" when the path has none. */
function withSlash(path) {
  return path.startsWith('/') ? path : `/${path}`;
}

/**
 * URL of an API route, e.g. buildApiUrl("/mobile/tags"). With no path, the API root itself
 * (where uploaded items are registered).
 * @param {string} [path]
 */
export function buildApiUrl(path = '') {
  const base = `${requireOrigin()}/api`;
  return path && path !== '/' ? `${base}${withSlash(path)}` : base;
}

/**
 * URL of a login route, e.g. buildAuthUrl("/mobile/session").
 * @param {string} path
 */
export function buildAuthUrl(path) {
  return `${requireOrigin()}/auth${withSlash(path)}`;
}

// --- Checking an address -----------------------------------------------------------------

const CHECK_TIMEOUT_MS = 10000;

/**
 * Asks an address whether it is a Onefold vault (GET /auth/vault, no login needed).
 * Returns a sentence for the person when it is not, or null when it is.
 *
 * In the Android app, fetch goes through Capacitor's native HTTP (capacitor.config.json),
 * so any vault can answer without browser CORS rules.
 *
 * @param {string} origin
 * @returns {Promise<string | null>}
 */
export async function checkVault(origin) {
  const host = hostOf(origin);
  let response;
  try {
    response = await fetch(`${origin}/auth/vault`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
  } catch (error) {
    console.warn('Vault check failed', error);
    return `Could not reach ${host}. Check the address and your connection.`;
  }

  let answer = null;
  try {
    answer = await response.json();
  } catch {
    // Not JSON: some other website.
  }

  const verdict = judgeVaultAnswer(response.ok ? answer : null, SUPPORTED_API_VERSION);
  if (verdict.ok) return null;
  return verdict.reason === 'too-new'
    ? `${host} is a newer Onefold vault than this app understands. Update the app.`
    : `${host} answered, but it is not a Onefold vault. Check the address.`;
}
