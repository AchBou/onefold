import { attemptLogin } from '../../auth/login-flow.mjs';
import { issueMobileReadToken } from '../../auth/mobile-session-tokens.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { parseJsonBody } from '../../http/request.mjs';
import { jsonResponse, serviceUnavailable, tooManyRequests, unauthorized } from '../../http/responses.mjs';

/**
 * POST /auth/mobile/session with { code }
 *
 * The phone's passphrase login. Answers { token, expiresAt } with a one-hour session token
 * (see auth/mobile-session-tokens.mjs).
 */
export const createMobileSessionHandler = defineRoute({
  name: 'createMobileSession',
  method: 'POST',
  access: null, // The passphrase in the body is the check.
  failureMessage: 'Login is temporarily unavailable. Try again later.',
  async handle({ event }) {
    const body = parseJsonBody(event);
    const login = await attemptLogin(body?.code, event);

    switch (login.status) {
      case 'ok':
        return jsonResponse(200, await issueMobileReadToken(), event);
      case 'locked':
        return tooManyRequests(login.retryAfterSeconds, event);
      case 'unavailable':
        return serviceUnavailable('Login is temporarily unavailable. Try again later.', event);
      default:
        return unauthorized(event);
    }
  }
});
