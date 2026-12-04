import { vaultInfoHandler } from '../../../src/handlers/auth/vault-info.mjs';

describe('GET /auth/vault', () => {
  it('says it is a Onefold vault, without a login', async () => {
    const response = await vaultInfoHandler({ requestContext: { http: { method: 'GET' } }, headers: {} });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ service: 'onefold', apiVersion: 1 });
  });
});
