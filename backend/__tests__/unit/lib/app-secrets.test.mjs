import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { mockClient } from 'aws-sdk-client-mock';
import { jest } from '@jest/globals';
import { Access } from '../../../src/auth/access.mjs';
import { getAppSecrets, resetAppSecretsCache } from '../../../src/config/app-secrets.mjs';
import { defineRoute } from '../../../src/http/define-route.mjs';

const SECRET_ARN = 'arn:aws:secretsmanager:us-west-2:111111111111:secret:app';
const secretWith = (fields) => ({ SecretString: JSON.stringify(fields) });

// A website route that only answers 200, to test the origin-secret check end to end.
const webRoute = defineRoute({
  name: 'test',
  method: 'GET',
  access: Access.WEB,
  preflight: false,
  handle: async () => ({ statusCode: 200, body: '' })
});
const callWeb = (secret) => webRoute({ httpMethod: 'GET', headers: { 'x-read-origin-secret': secret } });

describe('app secrets', () => {
  const smMock = mockClient(SecretsManagerClient);

  beforeEach(() => {
    smMock.reset();
    resetAppSecretsCache();
    process.env.APP_SECRETS_SECRET_ARN = SECRET_ARN;
  });

  afterEach(() => {
    delete process.env.APP_SECRETS_SECRET_ARN;
    resetAppSecretsCache();
    jest.restoreAllMocks();
  });

  it('should read the secret at runtime and cache it', async () => {
    smMock.on(GetSecretValueCommand).resolves(secretWith({ readOriginSecret: 'runtime-secret' }));

    await getAppSecrets();
    const secrets = await getAppSecrets();

    expect(secrets.readOriginSecret).toBe('runtime-secret');
    expect(smMock.commandCalls(GetSecretValueCommand)).toHaveLength(1);
    expect(smMock.commandCalls(GetSecretValueCommand)[0].args[0].input).toEqual({ SecretId: SECRET_ARN });
  });

  it('should pick up a rotated secret once the cache expires', async () => {
    smMock.on(GetSecretValueCommand)
      .resolvesOnce(secretWith({ readOriginSecret: 'old-secret' }))
      .resolves(secretWith({ readOriginSecret: 'new-secret' }));
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);

    expect((await callWeb('old-secret')).statusCode).toBe(200);

    clock.mockReturnValue(now + 61 * 1000);
    expect((await callWeb('old-secret')).statusCode).toBe(401);
    expect((await callWeb('new-secret')).statusCode).toBe(200);
  });

  it('should fall back to env vars when no secret ARN is set (local runs and tests)', async () => {
    delete process.env.APP_SECRETS_SECRET_ARN;

    const secrets = await getAppSecrets();

    expect(secrets.readOriginSecret).toBe('test-read-origin-secret');
    expect(smMock.commandCalls(GetSecretValueCommand)).toHaveLength(0);
  });

  it('should answer 500, not 401, when the secret cannot be read', async () => {
    smMock.on(GetSecretValueCommand).rejects(new Error('AccessDenied'));

    const result = await callWeb('anything');

    expect(result.statusCode).toBe(500);
    expect(JSON.parse(result.body).message).toBe('Authorization is temporarily unavailable');
  });

  it('should answer 500 when the secret lacks the field', async () => {
    smMock.on(GetSecretValueCommand).resolves(secretWith({ mobileReadTokenSecret: 'x' }));

    expect((await callWeb('anything')).statusCode).toBe(500);
  });
});
