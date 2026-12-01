import { identifyCaller } from '../auth/access.mjs';
import { corsPreflight, methodNotAllowed, serverError, unauthorized } from './responses.mjs';
import { getRequestMethod } from './request.mjs';

/**
 * Wraps a route's own logic with the steps every route needs (Decorator pattern).
 *
 * Every request goes through the same checks, in this order:
 *
 *   1. CORS preflight   OPTIONS requests from the apps get an empty 204 (when `preflight`).
 *   2. HTTP method      anything other than `method` gets 405.
 *   3. Access           the caller must match one of the `access` strategies, or gets 401.
 *   4. Your logic       `handle({ event, caller })` returns the response.
 *   5. Safety net       anything `handle` throws is logged and answered with 500.
 *
 * So a handler file only contains what is special about that route:
 *
 *     export const listDevicesHandler = defineRoute({
 *       name: 'listDevices',
 *       method: 'GET',
 *       access: Access.DEVICE,
 *       failureMessage: 'Failed to list devices',
 *       async handle({ event }) {
 *         return jsonResponse(200, { devices: await listDevices() }, event);
 *       }
 *     });
 *
 * @param {object}   options
 * @param {string}   options.name            Used in logs.
 * @param {string}   options.method          The one HTTP method this route answers.
 * @param {Array|null} options.access        Strategies from Access, or null for no check.
 * @param {boolean} [options.preflight=true] Answer CORS preflight (apps call cross-origin;
 *                                           the website does not).
 * @param {string}  [options.failureMessage] Message sent with an unexpected 500.
 * @param {Function} options.handle          async ({ event, caller }) => response
 */
export function defineRoute({
  name,
  method,
  access,
  preflight = true,
  failureMessage = 'Something went wrong',
  handle
}) {
  return async function routeHandler(event) {
    const requestMethod = getRequestMethod(event);

    // 1. CORS preflight
    if (preflight && requestMethod === 'OPTIONS') {
      return corsPreflight(event);
    }

    // 2. HTTP method
    if (requestMethod !== method) {
      return methodNotAllowed(`${name} only accepts ${method} method, you tried: ${requestMethod}`, event);
    }

    // 3. Access
    let caller = null;
    if (access) {
      try {
        caller = await identifyCaller(event, access);
      } catch (error) {
        console.error(`${name}: could not check access`, { error: error?.message || String(error) });
        return serverError('Authorization is temporarily unavailable', event);
      }

      if (!caller) {
        return unauthorized(event);
      }
    }

    // 4. The route's own logic, with 5. a safety net
    try {
      return await handle({ event, caller });
    } catch (error) {
      console.error(`${name} failed`, { error: error?.message || String(error) });
      return serverError(failureMessage, event);
    }
  };
}
