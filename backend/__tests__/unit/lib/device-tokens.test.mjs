import { sha256Hex } from '../../../src/auth/secure-compare.mjs';
import {
  createDeviceToken,
  isDeviceToken,
  parseDeviceToken,
  secretMatches
} from '../../../src/devices/device-tokens.mjs';

describe('device tokens', () => {
  it('creates a token whose secret matches the stored hash', () => {
    const { deviceId, token, secretHash } = createDeviceToken();

    const parsed = parseDeviceToken(token);

    expect(isDeviceToken(token)).toBe(true);
    expect(parsed.deviceId).toBe(deviceId);
    expect(secretMatches(parsed.secret, secretHash)).toBe(true);
  });

  it('never stores the secret itself, only its hash', () => {
    const { token, secretHash } = createDeviceToken();
    const { secret } = parseDeviceToken(token);

    expect(secretHash).toBe(sha256Hex(secret));
    expect(token).not.toContain(secretHash);
  });

  it('gives every device a different id and token', () => {
    const first = createDeviceToken();
    const second = createDeviceToken();

    expect(first.deviceId).not.toBe(second.deviceId);
    expect(first.token).not.toBe(second.token);
  });

  it('rejects anything that is not a well-formed device token', () => {
    const { token } = createDeviceToken();

    expect(parseDeviceToken(null)).toBeNull();
    expect(parseDeviceToken('eyJhdWQiOiJtb2JpbGUifQ.sig')).toBeNull(); // a phone session
    expect(parseDeviceToken('ofd_nothex.secret')).toBeNull();
    expect(parseDeviceToken(token.slice(0, -1))).toBeNull(); // secret too short
  });

  it('refuses a secret that does not match', () => {
    const device = createDeviceToken();
    const other = parseDeviceToken(createDeviceToken().token);

    expect(secretMatches(other.secret, device.secretHash)).toBe(false);
  });
});
