import assert from 'node:assert/strict';
import test from 'node:test';
import { hostOf, judgeVaultAnswer, parseVaultAddress } from '../src/lib/vault/vaultUrl.js';

test('a bare host name becomes an https origin', () => {
  assert.deepEqual(parseVaultAddress('  vault.example.com '), { ok: true, origin: 'https://vault.example.com' });
});

test('paths and slashes are dropped, so /api, /browse and the plain address are the same vault', () => {
  for (const typed of [
    'https://d111.cloudfront.net',
    'https://d111.cloudfront.net/',
    'https://d111.cloudfront.net/api',
    'https://d111.cloudfront.net/browse?tags=sun'
  ]) {
    assert.deepEqual(parseVaultAddress(typed), { ok: true, origin: 'https://d111.cloudfront.net' });
  }
});

test('plain http is refused, except on this computer for development', () => {
  assert.equal(parseVaultAddress('http://vault.example.com').ok, false);
  assert.deepEqual(parseVaultAddress('http://localhost:3000/api'), { ok: true, origin: 'http://localhost:3000' });
  assert.deepEqual(parseVaultAddress('http://127.0.0.1:3000'), { ok: true, origin: 'http://127.0.0.1:3000' });
});

test('empty, broken and incomplete addresses explain what is wrong', () => {
  assert.match(parseVaultAddress('').reason, /Type the address/);
  assert.match(parseVaultAddress('https://exa mple.com').reason, /does not look like/);
  assert.match(parseVaultAddress('myvault').reason, /missing its ending/);
  assert.match(parseVaultAddress('ftp://vault.example.com').reason, /https/);
});

test('only a Onefold answer counts as a vault, and a newer vault asks for an app update', () => {
  assert.deepEqual(judgeVaultAnswer({ service: 'onefold', apiVersion: 1 }, 1), { ok: true });
  assert.deepEqual(judgeVaultAnswer({ service: 'onefold', apiVersion: 2 }, 1), { ok: false, reason: 'too-new' });
  assert.deepEqual(judgeVaultAnswer({ message: 'Not Found' }, 1), { ok: false, reason: 'not-a-vault' });
  assert.deepEqual(judgeVaultAnswer(null, 1), { ok: false, reason: 'not-a-vault' });
});

test('the host is shown without the scheme', () => {
  assert.equal(hostOf('https://vault.example.com'), 'vault.example.com');
  assert.equal(hostOf('http://localhost:3000'), 'localhost:3000');
});
