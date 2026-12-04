import { buildApiUrl, buildAuthUrl } from './vaultAddress.svelte.js';
import { httpFetch } from '../config/httpClient.js';
import { deviceSession, forgetPairing } from './deviceSession.svelte.js';

// One place for every call to the vault's API (Facade pattern).
//
// The rest of the app calls `vaultRequest(buildApiUrl('/assets/<id>/integrity'))` and gets
// JSON back. This file takes care of:
//
//   - the device token header
//   - JSON bodies and answers
//   - turning failures into a readable VaultApiError
//   - signing this PC out when the vault no longer accepts its token (401)
//
// Uploads of the files themselves go straight to S3 with signed URLs, not through here.

/** An error answer from the vault, with its HTTP status and the server's message. */
export class VaultApiError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {any} [body]
   */
  constructor(message, status, body = null) {
    super(message);
    this.name = 'VaultApiError';
    this.status = status;
    this.body = body;
  }
}

/**
 * Sends a request to the vault and returns the JSON answer.
 *
 * @param {string} url       Full URL, from buildApiUrl() or buildAuthUrl().
 * @param {object} [options]
 * @param {string} [options.method='GET']
 * @param {any}    [options.body]          Sent as JSON when given.
 * @param {boolean} [options.withDevice=true] Send this PC's device token.
 * @returns {Promise<any>}
 */
export async function vaultRequest(url, { method = 'GET', body, withDevice = true } = {}) {
  /** @type {Record<string, string>} */
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (withDevice && deviceSession.token) {
    headers.Authorization = `Bearer ${deviceSession.token}`;
  }

  const response = await httpFetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  const answer = await readJson(response);

  if (!response.ok) {
    // The vault removed this device (or never knew it): show the pairing screen again.
    if (response.status === 401 && withDevice) {
      forgetPairing();
    }
    const message = answer?.message || `The vault answered ${response.status}`;
    throw new VaultApiError(message, response.status, answer);
  }

  return answer;
}

/**
 * Reads a JSON answer, or null when there is no body or it is not JSON.
 * @param {Response} response
 */
async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

// --- Devices --------------------------------------------------------------------------

/**
 * Pairs this PC with the vault using the vault passphrase.
 * @param {string} code  the vault passphrase
 * @param {string} name  a name for this PC, shown in the device list
 * @returns {Promise<{ token: string, device: import('./deviceSession.svelte.js').PairedDevice }>}
 */
export function pairDevice(code, name) {
  return vaultRequest(buildAuthUrl('/devices'), { method: 'POST', body: { code, name }, withDevice: false });
}

/**
 * @typedef {{ deviceId: string, name: string, pairedAt: string, lastUsedAt?: string, current: boolean }} DeviceListEntry
 * @returns {Promise<DeviceListEntry[]>} every paired device, newest first
 */
export async function listDevices() {
  return (await vaultRequest(buildApiUrl('/devices'))).devices;
}

/**
 * Signs a device out of the vault for good.
 * @param {string} deviceId
 */
export function revokeDevice(deviceId) {
  return vaultRequest(buildApiUrl(`/devices/${deviceId}`), { method: 'DELETE' });
}
