import { attemptLogin } from '../../auth/login-flow.mjs';
import { DEFAULT_OWNER_ID, saveDevice, toPublicDevice } from '../../devices/device-repository.mjs';
import { createDeviceToken } from '../../devices/device-tokens.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { parseJsonBody } from '../../http/request.mjs';
import {
  badRequest,
  jsonResponse,
  serviceUnavailable,
  tooManyRequests,
  unauthorized
} from '../../http/responses.mjs';

const MAX_NAME_LENGTH = 60;

/** A readable device name: trimmed, single spaces, at most 60 characters. */
export function cleanDeviceName(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const name = value.replace(/\s+/g, ' ').trim();
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) {
    return null;
  }

  return name;
}

/**
 * POST /auth/devices with { code, name }
 *
 * Pairs a new device. The person types the vault passphrase once on the device; in return
 * the device gets its own token, which it keeps and sends as "Authorization: Bearer <token>".
 *
 * The passphrase goes through the same login limiter as the website and phone logins, so
 * pairing cannot be used to guess it faster.
 */
export const pairDeviceHandler = defineRoute({
  name: 'pairDevice',
  method: 'POST',
  access: null, // The passphrase in the body is the check.
  failureMessage: 'Failed to pair the device',
  async handle({ event }) {
    const body = parseJsonBody(event);
    const name = cleanDeviceName(body?.name);
    if (!body || !name) {
      return badRequest(`Give the device a name of 1 to ${MAX_NAME_LENGTH} characters`, event);
    }

    const login = await attemptLogin(body.code, event);
    if (login.status === 'locked') {
      return tooManyRequests(login.retryAfterSeconds, event);
    }
    if (login.status === 'unavailable') {
      return serviceUnavailable('Pairing is temporarily unavailable. Try again later.', event);
    }
    if (login.status !== 'ok') {
      return unauthorized(event);
    }

    const { deviceId, token, secretHash } = createDeviceToken();
    const now = new Date().toISOString();
    const device = {
      deviceId,
      ownerId: DEFAULT_OWNER_ID,
      name,
      secretHash,
      pairedAt: now,
      lastUsedAt: now
    };

    await saveDevice(device);
    console.info('pairDevice succeeded', { deviceId, name });

    // The token is only ever shown here. The server keeps its hash, not the token.
    return jsonResponse(201, { device: toPublicDevice(device), token }, event);
  }
});
