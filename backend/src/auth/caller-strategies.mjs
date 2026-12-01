import { getAppSecret } from '../config/app-secrets.mjs';
import { DEFAULT_OWNER_ID } from '../config/owners.mjs';
import { findDevice, markDeviceUsed } from '../devices/device-repository.mjs';
import { isDeviceToken, parseDeviceToken, secretMatches } from '../devices/device-tokens.mjs';
import { getBearerToken, getHeader } from '../http/request.mjs';
import { verifyMobileReadToken } from './mobile-session-tokens.mjs';
import { secureEquals } from './secure-compare.mjs';

// Who is calling? (Strategy pattern)
//
// Onefold has three kinds of callers, and each proves itself differently. Each strategy
// below knows one way and has the same shape:
//
//     { kind, identify(event) }  ->  a caller object, or null when it does not apply
//
// A route lists the strategies it accepts (see access.mjs). Adding a new kind of caller
// means adding one strategy here, not editing every handler.
//
// A caller object always has `kind` and `ownerId` (whose vault it may use), plus details
// where useful:
//
//     { kind: 'web', ownerId: 'owner' }
//     { kind: 'phone', ownerId: 'owner' }
//     { kind: 'device', ownerId: 'owner', deviceId: '3f9a…', deviceName: 'Office PC' }

/**
 * The website. Its requests come through CloudFront, which adds a secret header that only
 * CloudFront knows. The browser itself proved the passphrase earlier (signed cookies).
 * The cookies do not say who the person is, so the website reads the default owner's vault.
 */
export const webVisitor = {
  kind: 'web',
  async identify(event) {
    const provided = getHeader(event, 'x-read-origin-secret');
    if (!provided) {
      return null;
    }

    const expected = await getAppSecret('readOriginSecret');
    return secureEquals(provided, expected) ? { kind: 'web', ownerId: DEFAULT_OWNER_ID } : null;
  }
};

/** The phone app, with a one-hour session token from the passphrase login. */
export const phoneSession = {
  kind: 'phone',
  async identify(event) {
    const token = getBearerToken(event);
    if (!token || isDeviceToken(token)) {
      return null;
    }

    const payload = await verifyMobileReadToken(token);
    return payload ? { kind: 'phone', ownerId: payload.sub } : null;
  }
};

/** A paired device (the desktop app), with its own long-lived device token. */
export const pairedDevice = {
  kind: 'device',
  async identify(event) {
    const parsed = parseDeviceToken(getBearerToken(event));
    if (!parsed) {
      return null;
    }

    const device = await findDevice(parsed.deviceId);
    if (!device || !secretMatches(parsed.secret, device.secretHash)) {
      return null;
    }

    await markDeviceUsed(device);
    return {
      kind: 'device',
      ownerId: device.ownerId,
      deviceId: device.deviceId,
      deviceName: device.name
    };
  }
};
