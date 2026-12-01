// Small helpers for reading an API Gateway HTTP API (payload v2) event.
//
// Handlers should never dig through `event` themselves: going through these helpers keeps
// the "where does this value come from?" question answered in one place.

/** The HTTP method, e.g. "GET". HTTP API v2 events keep it under requestContext. */
export function getRequestMethod(event) {
  return event?.httpMethod || event?.requestContext?.http?.method || '';
}

/** The request path, used in logs. */
export function getRequestPath(event) {
  return event?.requestContext?.http?.path || event?.path || '';
}

/** Reads a header by name, ignoring case (API Gateway lowercases names, tests may not). */
export function getHeader(event, name) {
  const wanted = name.toLowerCase();
  const headers = event?.headers || {};

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) {
      return value;
    }
  }

  return undefined;
}

/** The token from an "Authorization: Bearer <token>" header, or null. */
export function getBearerToken(event) {
  const authorization = getHeader(event, 'authorization');
  if (typeof authorization !== 'string') {
    return null;
  }

  const [scheme, token] = authorization.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    return null;
  }

  return token;
}

/** A path parameter such as the `{id}` in "/api/assets/{id}". */
export function getPathParam(event, name) {
  return event?.pathParameters?.[name] ?? null;
}

/** A query string parameter such as `?limit=24`. */
export function getQueryParam(event, name) {
  return event?.queryStringParameters?.[name] ?? null;
}

/**
 * The JSON body as an object. Returns null when the body is not valid JSON, so callers can
 * answer 400. An empty body counts as `{}`.
 */
export function parseJsonBody(event) {
  try {
    const raw = event?.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : event?.body;
    return JSON.parse(raw || '{}');
  } catch {
    return null;
  }
}
