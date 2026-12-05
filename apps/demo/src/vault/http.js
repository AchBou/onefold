// Small HTTP helpers for the pretend vault: JSON answers, error answers shaped like the real
// vault's ({ code, message }), and a router that matches "/api/assets/:id/tags" patterns.

/**
 * @param {number} status
 * @param {any} body
 * @param {Record<string, string>} [headers]
 */
export function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers }
  });
}

/** The real vault's error codes, by status. */
const ERROR_CODES = {
  400: 'bad_request',
  401: 'unauthorized',
  404: 'not_found',
  409: 'conflict'
};

/**
 * An error answer, e.g. problem(404, 'Item not found').
 * @param {number} status
 * @param {string} message
 * @param {Record<string, any>} [extra]  more fields, such as { missing: [...] }
 */
export function problem(status, message, extra = {}) {
  return json(status, { code: ERROR_CODES[status] || 'error', message, ...extra });
}

/** Reads a JSON request body, or null when there is none or it is not JSON. @param {Request} request */
export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/**
 * @typedef {{ request: Request, url: URL, params: Record<string, string> }} RouteContext
 * @typedef {(context: RouteContext) => Promise<Response> | Response} RouteHandler
 */

/**
 * Matches a method and path to a handler (Router pattern). Patterns are tried in the order
 * they were added, so add "/api/tags" before "/api/:id".
 */
export class Router {
  /** @type {{ method: string, parts: string[], handler: RouteHandler }[]} */
  #routes = [];

  /**
   * @param {string} method   "GET", "POST", ...
   * @param {string} pattern  e.g. "/api/assets/:id/tags"
   * @param {RouteHandler} handler
   */
  add(method, pattern, handler) {
    this.#routes.push({ method, parts: pattern.split('/'), handler });
    return this;
  }

  /**
   * The handler and path parameters for a request, or null when no route matches.
   * @param {string} method
   * @param {string} pathname
   */
  find(method, pathname) {
    const pathParts = pathname.split('/');
    for (const route of this.#routes) {
      if (route.method !== method || route.parts.length !== pathParts.length) continue;

      /** @type {Record<string, string>} */
      const params = {};
      const matches = route.parts.every((part, index) => {
        if (part.startsWith(':')) {
          params[part.slice(1)] = decodeURIComponent(pathParts[index]);
          return pathParts[index] !== '';
        }
        return part === pathParts[index];
      });
      if (matches) return { handler: route.handler, params };
    }
    return null;
  }
}
