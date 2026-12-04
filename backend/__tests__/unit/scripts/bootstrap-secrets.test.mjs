import { jest } from '@jest/globals';
import { mockClient } from 'aws-sdk-client-mock';
import {
  CreateSecretCommand,
  GetSecretValueCommand,
  PutSecretValueCommand,
  ResourceNotFoundException,
  SecretsManagerClient
} from '@aws-sdk/client-secrets-manager';
import { GetParameterCommand, ParameterNotFound, PutParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

// The passphrase prompt is replaced, so no terminal is needed.
const askNewPassphrase = jest.fn(async () => 'velvet lantern orbit pickle');
jest.unstable_mockModule('../../../scripts/lib/prompts.mjs', () => ({
  ask: jest.fn(),
  askHidden: jest.fn(),
  askNewPassphrase
}));
const { bootstrapSecrets, secretNames } = await import('../../../scripts/bootstrap-secrets.mjs');

const secrets = mockClient(SecretsManagerClient);
const ssm = mockClient(SSMClient);
const names = secretNames('vault');
const notFound = () => new ResourceNotFoundException({ message: 'missing', $metadata: {} });
const noParameter = () => new ParameterNotFound({ message: 'missing', $metadata: {} });
const created = (name) => secrets.commandCalls(CreateSecretCommand).find((call) => call.args[0].input.Name === name)?.args[0].input;

describe('bootstrapSecrets', () => {
  beforeEach(() => {
    secrets.reset();
    ssm.reset();
    askNewPassphrase.mockClear();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  it('names everything after the stack, as template.yaml expects', () => {
    expect(names).toEqual({
      appSecrets: 'vault/app-secrets',
      privateKey: 'vault/cloudfront-private-key',
      publicKey: '/vault/cloudfront-public-key'
    });
  });

  it('creates the key pair and the app secret on a fresh account', async () => {
    secrets.on(GetSecretValueCommand).rejects(notFound());
    ssm.on(GetParameterCommand).rejects(noParameter());

    await bootstrapSecrets({ stackName: 'vault', region: 'us-west-2' });

    expect(created(names.privateKey).SecretString).toContain('BEGIN PRIVATE KEY');
    expect(ssm.commandCalls(PutParameterCommand)[0].args[0].input).toMatchObject({
      Name: names.publicKey,
      Type: 'String',
      Value: expect.stringContaining('BEGIN PUBLIC KEY')
    });

    const app = JSON.parse(created(names.appSecrets).SecretString);
    expect(app.readAccessCodeHash).toMatch(/^scrypt/);
    expect(app.readOriginSecret).toHaveLength(43);
    expect(app.mobileReadTokenSecret).not.toBe(app.readOriginSecret);
    expect(askNewPassphrase).toHaveBeenCalledTimes(1);
  });

  it('keeps everything that exists, so running it again changes nothing', async () => {
    const existing = { readAccessCodeHash: 'scrypt$kept', readOriginSecret: 'a', mobileReadTokenSecret: 'b' };
    secrets.on(GetSecretValueCommand, { SecretId: names.privateKey }).resolves({ SecretString: 'PEM' });
    secrets.on(GetSecretValueCommand, { SecretId: names.appSecrets }).resolves({ SecretString: JSON.stringify(existing) });
    ssm.on(GetParameterCommand).resolves({ Parameter: { Value: 'PEM' } });

    await bootstrapSecrets({ stackName: 'vault', region: 'us-west-2' });

    expect(secrets.commandCalls(CreateSecretCommand)).toHaveLength(0);
    expect(secrets.commandCalls(PutSecretValueCommand)).toHaveLength(0);
    expect(ssm.commandCalls(PutParameterCommand)).toHaveLength(0);
    expect(askNewPassphrase).not.toHaveBeenCalled();
  });

  it('adds a missing key to the app secret without touching the passphrase', async () => {
    secrets.on(GetSecretValueCommand, { SecretId: names.privateKey }).resolves({ SecretString: 'PEM' });
    secrets.on(GetSecretValueCommand, { SecretId: names.appSecrets })
      .resolves({ SecretString: JSON.stringify({ readAccessCodeHash: 'scrypt$kept', readOriginSecret: 'a' }) });
    ssm.on(GetParameterCommand).resolves({ Parameter: { Value: 'PEM' } });

    await bootstrapSecrets({ stackName: 'vault', region: 'us-west-2' });

    const saved = JSON.parse(secrets.commandCalls(PutSecretValueCommand)[0].args[0].input.SecretString);
    expect(saved).toMatchObject({ readAccessCodeHash: 'scrypt$kept', readOriginSecret: 'a' });
    expect(saved.mobileReadTokenSecret).toBeTruthy();
    expect(askNewPassphrase).not.toHaveBeenCalled();
  });

  it('refuses to make half a key pair', async () => {
    secrets.on(GetSecretValueCommand, { SecretId: names.privateKey }).resolves({ SecretString: 'PEM' });
    ssm.on(GetParameterCommand).rejects(noParameter());

    await expect(bootstrapSecrets({ stackName: 'vault', region: 'us-west-2' }))
      .rejects.toThrow(/Only half of the cookie key pair exists/);
    expect(secrets.commandCalls(CreateSecretCommand)).toHaveLength(0);
  });
});
