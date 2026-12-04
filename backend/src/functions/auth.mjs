import { createMobileSessionHandler } from '../handlers/auth/create-mobile-session.mjs';
import { createSessionHandler } from '../handlers/auth/create-session.mjs';
import { vaultInfoHandler } from '../handlers/auth/vault-info.mjs';
import { pairDeviceHandler } from '../handlers/devices/pair-device.mjs';
import { createRouter } from '../http/router.mjs';

// AuthFunction: everything that starts from the vault passphrase.
//
// - the website login (signed CloudFront cookies)
// - the phone login (one-hour session token)
// - pairing a device (long-lived device token)
// - "is this a Onefold vault?" for apps checking a typed vault address
//
// Every key here must also be an HttpApi event of AuthFunction in template.yaml
// (a unit test checks they match).
export const routes = {
  'GET /auth/session': createSessionHandler,
  'POST /auth/session': createSessionHandler,
  'OPTIONS /auth/session': createSessionHandler,
  'POST /auth/mobile/session': createMobileSessionHandler,
  'OPTIONS /auth/mobile/session': createMobileSessionHandler,
  'POST /auth/devices': pairDeviceHandler,
  'OPTIONS /auth/devices': pairDeviceHandler,
  'GET /auth/vault': vaultInfoHandler
};

export const handler = createRouter(routes);
