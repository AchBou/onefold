import { getAppSecret } from '../config/app-secrets.mjs';
import { getHeader } from '../http/request.mjs';
import { secureEquals, sha256Hex } from './secure-compare.mjs';

// Where does a login come from?
//
// The login limiter counts wrong passphrases per address, so one person guessing cannot lock
// everyone else out. Requests reach the API in two ways:
//
//   - Straight to API Gateway (the phone and desktop apps can use the execute-api URL).
//     API Gateway sees the caller itself: `requestContext.http.sourceIp`.
//   - Through CloudFront (the website). API Gateway then only sees a CloudFront server, so
//     CloudFront passes the real visitor in the `CloudFront-Viewer-Address` header
//     ("203.0.113.7:51234" or "2001:db8::1:51234").
//
// Anyone can send a `CloudFront-Viewer-Address` header straight to API Gateway, so it is
// only believed when the request also carries the origin secret that only CloudFront adds.

const UNKNOWN_ADDRESS = 'unknown';

/** "203.0.113.7:51234" -> "203.0.113.7", "2001:db8::1:443" -> "2001:db8::1". */
export function stripPort(viewerAddress) {
  const lastColon = viewerAddress.lastIndexOf(':');
  return lastColon > 0 ? viewerAddress.slice(0, lastColon) : viewerAddress;
}

/**
 * Expands an IPv6 address to its 8 groups, e.g. "2001:db8::1" ->
 * ["2001", "db8", "0", "0", "0", "0", "0", "1"]. Returns null when it is not IPv6.
 */
function ipv6Groups(address) {
  if (!address.includes(':')) {
    return null;
  }

  const [head, tail] = address.toLowerCase().split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  const missing = 8 - headGroups.length - tailGroups.length;
  if (missing < 0 || (tail === undefined && missing !== 0)) {
    return null;
  }

  return [...headGroups, ...Array(missing).fill('0'), ...tailGroups];
}

/**
 * The address the limiter counts by. IPv4 addresses are used as they are. For IPv6 only the
 * first half (the /64 network) counts: one home or phone usually gets a whole /64, so
 * counting single IPv6 addresses would let a guesser switch address after every attempt.
 */
export function limiterAddress(ip) {
  if (typeof ip !== 'string' || ip.trim() === '') {
    return UNKNOWN_ADDRESS;
  }

  const address = ip.trim();
  const groups = ipv6Groups(address);
  if (!groups) {
    return address;
  }

  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** The visitor's IP, trusting CloudFront's header only on requests that came through it. */
async function visitorIp(event) {
  const viewerAddress = getHeader(event, 'cloudfront-viewer-address');
  if (viewerAddress) {
    const originSecret = getHeader(event, 'x-read-origin-secret');
    const cameThroughCloudFront = originSecret
      && secureEquals(originSecret, await getAppSecret('readOriginSecret'));
    if (cameThroughCloudFront) {
      return stripPort(viewerAddress);
    }
  }

  return event?.requestContext?.http?.sourceIp ?? null;
}

/**
 * A short, stable key for the caller's address, e.g. "a1b2c3…".
 *
 * The key is a hash, so the login table never holds raw IP addresses (its rows expire within
 * two hours anyway). Callers without any address share one "unknown" key.
 */
export async function clientKeyFor(event) {
  const address = limiterAddress(await visitorIp(event));
  return sha256Hex(address).slice(0, 32);
}
