// Where the vault's API lives.
//
// VITE_API_BASE_URL points at the API, ending in "/api", for example:
//   https://abc123.execute-api.us-west-2.amazonaws.com/api
//
// Pairing lives next to it under "/auth" (see buildAuthUrl). The app holds no keys of its
// own: after pairing it uses a device token (see lib/vault/deviceSession.svelte.js).

const env = import.meta.env;

/**
 * @param {string} name
 * @param {string | undefined} value
 * @returns {string}
 */
const requireEnv = (name, value) => {
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

/**
 * @param {string} value
 * @returns {string}
 */
const trimTrailingSlash = (value) => value.replace(/\/+$/, "");

/** @param {string} path */
const withLeadingSlash = (path) => (path.startsWith("/") ? path : `/${path}`);

export const API_BASE_URL = trimTrailingSlash(
  requireEnv("VITE_API_BASE_URL", env.VITE_API_BASE_URL)
);

/** The vault's origin with "/auth": the API base URL without its trailing "/api". */
const AUTH_BASE_URL = `${API_BASE_URL.replace(/\/api$/, "")}/auth`;

/**
 * URL of an API route, e.g. buildApiUrl("/assets/<id>"). With no path, the API root itself
 * (where uploaded items are registered).
 * @param {string} [path]
 */
export function buildApiUrl(path = "") {
  return path ? `${API_BASE_URL}${withLeadingSlash(path)}` : API_BASE_URL;
}

/**
 * URL of an auth route, e.g. buildAuthUrl("/devices").
 * @param {string} path
 */
export function buildAuthUrl(path) {
  return `${AUTH_BASE_URL}${withLeadingSlash(path)}`;
}
