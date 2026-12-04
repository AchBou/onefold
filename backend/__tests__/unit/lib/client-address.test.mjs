import { clientKeyFor, limiterAddress, stripPort } from '../../../src/auth/client-address.mjs';
import { sha256Hex } from '../../../src/auth/secure-compare.mjs';

const keyOf = (address) => sha256Hex(address).slice(0, 32);

function eventFrom({ sourceIp, viewerAddress, originSecret } = {}) {
  const headers = {};
  if (viewerAddress) headers['cloudfront-viewer-address'] = viewerAddress;
  if (originSecret) headers['x-read-origin-secret'] = originSecret;
  return { headers, requestContext: { http: { method: 'POST', sourceIp } } };
}

describe('client address for the login limiter', () => {
  describe('stripPort', () => {
    it('removes the port from IPv4 and IPv6 viewer addresses', () => {
      expect(stripPort('203.0.113.7:51234')).toBe('203.0.113.7');
      expect(stripPort('2001:db8::1:443')).toBe('2001:db8::1');
    });
  });

  describe('limiterAddress', () => {
    it('keeps IPv4 addresses as they are', () => {
      expect(limiterAddress('203.0.113.7')).toBe('203.0.113.7');
    });

    it('counts IPv6 by its /64 network, however the address is written', () => {
      expect(limiterAddress('2001:db8:aa:bb::1')).toBe('2001:db8:aa:bb::/64');
      expect(limiterAddress('2001:0db8:00aa:00bb:1111:2222:3333:4444')).toBe('2001:db8:aa:bb::/64');
      expect(limiterAddress('2001:db8::5')).toBe('2001:db8:0:0::/64');
    });

    it('puts callers without an address in one shared bucket', () => {
      expect(limiterAddress(undefined)).toBe('unknown');
      expect(limiterAddress('  ')).toBe('unknown');
    });
  });

  describe('clientKeyFor', () => {
    it('uses the API Gateway source IP for direct calls, hashed', async () => {
      const key = await clientKeyFor(eventFrom({ sourceIp: '198.51.100.4' }));

      expect(key).toBe(keyOf('198.51.100.4'));
      expect(key).not.toContain('198.51');
    });

    it("trusts CloudFront's viewer address when the origin secret is present", async () => {
      const event = eventFrom({
        sourceIp: '130.176.0.1', // a CloudFront server
        viewerAddress: '203.0.113.7:51234',
        originSecret: process.env.READ_ORIGIN_SECRET
      });

      await expect(clientKeyFor(event)).resolves.toBe(keyOf('203.0.113.7'));
    });

    it('ignores a viewer address sent without the origin secret (a forged header)', async () => {
      const forged = eventFrom({ sourceIp: '198.51.100.4', viewerAddress: '203.0.113.7:1' });
      const wrongSecret = eventFrom({ sourceIp: '198.51.100.4', viewerAddress: '203.0.113.7:1', originSecret: 'guess' });

      await expect(clientKeyFor(forged)).resolves.toBe(keyOf('198.51.100.4'));
      await expect(clientKeyFor(wrongSecret)).resolves.toBe(keyOf('198.51.100.4'));
    });
  });
});
