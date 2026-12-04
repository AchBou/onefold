import { verifyAccessCode } from './access-code.mjs';
import { clientKeyFor } from './client-address.mjs';
import { checkLoginAllowed, recordLoginFailure } from './login-limiter.mjs';

/**
 * Shared login sequence for the web and mobile session handlers:
 * find the caller's address -> limiter check -> code check -> record a failure.
 *
 * @param {string} code the passphrase the person typed
 * @param {object} event the API Gateway event, used to find the caller's address
 *
 * Returns one of:
 *   { status: 'ok' }
 *   { status: 'invalid' }
 *   { status: 'locked', retryAfterSeconds }
 *   { status: 'unavailable' }   limiter or secret lookup failed; never lets the attempt through
 */
export async function attemptLogin(code, event) {
  let clientKey;
  let gate;
  try {
    clientKey = await clientKeyFor(event);
    gate = await checkLoginAllowed(clientKey);
  } catch (error) {
    console.error('Login limiter check failed; refusing login', { error });
    return { status: 'unavailable' };
  }

  if (!gate.allowed) {
    return { status: 'locked', retryAfterSeconds: gate.retryAfterSeconds };
  }

  let valid;
  try {
    valid = await verifyAccessCode(code);
  } catch (error) {
    console.error('Access code verification failed', { error });
    return { status: 'unavailable' };
  }

  if (!valid) {
    try {
      await recordLoginFailure(clientKey);
    } catch (error) {
      console.error('Failed to record login failure', { error });
    }
    return { status: 'invalid' };
  }

  return { status: 'ok' };
}
