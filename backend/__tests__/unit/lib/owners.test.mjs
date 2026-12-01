import crypto from 'node:crypto';
import { DEFAULT_OWNER_ID, isValidOwnerId, requireOwnerId } from '../../../src/config/owners.mjs';
import { issueMobileReadToken, verifyMobileReadToken } from '../../../src/auth/mobile-session-tokens.mjs';
import { itemKey, toPublicItem } from '../../../src/items/items-repository.mjs';
import { withMediaKeys } from '../../../src/items/media-links.mjs';
import { originalObjectKey, ownerFolder, thumbnailObjectKey } from '../../../src/items/storage.mjs';

const id = 'a'.repeat(64);

describe('owners', () => {
  it('accepts simple owner ids and rejects anything that could escape a folder', () => {
    expect(isValidOwnerId(DEFAULT_OWNER_ID)).toBe(true);
    expect(isValidOwnerId('anna-2')).toBe(true);
    for (const bad of ['', '../other', 'a/b', 'Owner', 'a'.repeat(41), null, 42]) {
      expect(isValidOwnerId(bad)).toBe(false);
    }
    expect(() => requireOwnerId('../other')).toThrow('Invalid owner id');
  });

  it('puts every file under its owner\'s folder', () => {
    expect(ownerFolder('anna')).toBe('u/anna/');
    expect(originalObjectKey('anna', id, 'JPG')).toBe(`u/anna/files/${id}.jpg`);
    expect(thumbnailObjectKey('anna', id)).toBe(`u/anna/thumbnails/thumbnail-${id}.jpeg`);
    expect(() => originalObjectKey('../x', id, 'jpg')).toThrow();
  });

  it('keys items by owner, then content hash', () => {
    expect(itemKey('anna', id)).toEqual({ ownerId: 'anna', id });
    expect(() => itemKey(undefined, id)).toThrow();
  });

  it('never sends the owner to clients, and gives the website its file paths', () => {
    const item = { ownerId: 'anna', id, ext: 'png', status: 'active' };

    expect(toPublicItem(item)).toEqual({ id, ext: 'png', status: 'active' });
    expect(withMediaKeys(item)).toEqual({
      id,
      ext: 'png',
      status: 'active',
      fileKey: `u/anna/files/${id}.png`,
      thumbnailKey: `u/anna/thumbnails/thumbnail-${id}.jpeg`
    });
  });

  it('records the owner in phone session tokens', async () => {
    const { token } = await issueMobileReadToken('anna');

    expect((await verifyMobileReadToken(token)).sub).toBe('anna');
  });

  it('refuses a correctly signed phone token without a valid owner', async () => {
    // A token signed with the real secret but carrying a bad owner must still fail.
    const payload = Buffer.from(JSON.stringify({
      aud: 'mobile-read',
      sub: '../other',
      exp: Math.floor(Date.now() / 1000) + 60
    })).toString('base64url');
    const signature = crypto
      .createHmac('sha256', process.env.MOBILE_READ_TOKEN_SECRET)
      .update(payload)
      .digest('base64url');

    expect(await verifyMobileReadToken(`${payload}.${signature}`)).toBeNull();
  });
});
