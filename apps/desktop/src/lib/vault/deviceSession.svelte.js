// This PC's pairing with the vault.
//
// After pairing (see PairingView.svelte), the vault gives this PC its own device token.
// It is kept in the app's local storage and sent with every request as
// "Authorization: Bearer <token>" (see vaultApi.js).
//
// The state below is reactive ($state), so the page switches between the pairing screen
// and the uploader by itself when this PC is paired or signed out.

const STORAGE_KEY = 'onefold-device-session-v1';

/**
 * @typedef {{ deviceId: string, name: string, pairedAt?: string }} PairedDevice
 * @typedef {{ token: string | null, device: PairedDevice | null }} DeviceSession
 */

/** @returns {DeviceSession} */
function loadSavedSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (typeof saved?.token === 'string' && saved.device?.deviceId) {
      return { token: saved.token, device: saved.device };
    }
  } catch {
    // A damaged entry means "not paired"; the person pairs again.
  }
  return { token: null, device: null };
}

/** The current session. Read it anywhere; change it only through the functions below. */
export const deviceSession = $state(loadSavedSession());

/** True when this PC has a device token. */
export function isPaired() {
  return Boolean(deviceSession.token);
}

/**
 * Remembers a new pairing.
 * @param {string} token
 * @param {PairedDevice} device
 */
export function savePairing(token, device) {
  deviceSession.token = token;
  deviceSession.device = device;
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, device }));
}

/** Forgets the pairing on this PC (after unpairing, or when the vault no longer knows it). */
export function forgetPairing() {
  deviceSession.token = null;
  deviceSession.device = null;
  localStorage.removeItem(STORAGE_KEY);
}
