import { jest } from '@jest/globals';
import { mockClient } from 'aws-sdk-client-mock';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';
import { checkLoginAllowed, recordLoginFailure } from '../../../src/auth/login-limiter.mjs';

const NOW = 1_800_000_000;
const HOUR = Math.floor(NOW / 3600);
const CLIENT = 'client-a';
const OTHER_CLIENT = 'client-b';

const lockKey = (prefix) => ({ Key: { pk: `${prefix}#lock` } });
const counterKey = (prefix) => ({ Key: { pk: `${prefix}#${HOUR}` } });
const putLocks = (ddbMock) => ddbMock.commandCalls(PutCommand).map((call) => call.args[0].input.Item);

const ddbMock = mockClient(DynamoDBDocumentClient);

describe('login limiter (per address, with a global backstop)', () => {
  beforeEach(() => {
    ddbMock.reset();
    ddbMock.on(GetCommand).resolves({});
    ddbMock.on(PutCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({ Attributes: { failures: 1 } });
    jest.spyOn(Date, 'now').mockReturnValue(NOW * 1000);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('checkLoginAllowed', () => {
    it('allows logins when neither the address nor everyone is locked', async () => {
      await expect(checkLoginAllowed(CLIENT)).resolves.toEqual({ allowed: true });
    });

    it('blocks a locked address but not other addresses', async () => {
      ddbMock.on(GetCommand, lockKey(`ip#${CLIENT}`)).resolves({ Item: { lockedUntil: NOW + 600 } });

      await expect(checkLoginAllowed(CLIENT)).resolves.toEqual({ allowed: false, retryAfterSeconds: 600 });
      await expect(checkLoginAllowed(OTHER_CLIENT)).resolves.toEqual({ allowed: true });
    });

    it('blocks every address while the global lock is active', async () => {
      ddbMock.on(GetCommand, lockKey('global')).resolves({ Item: { lockedUntil: NOW + 300 } });

      await expect(checkLoginAllowed(OTHER_CLIENT)).resolves.toEqual({ allowed: false, retryAfterSeconds: 300 });
    });

    it('waits for the longer lock when both are active', async () => {
      ddbMock.on(GetCommand, lockKey(`ip#${CLIENT}`)).resolves({ Item: { lockedUntil: NOW + 900 } });
      ddbMock.on(GetCommand, lockKey('global')).resolves({ Item: { lockedUntil: NOW + 300 } });

      await expect(checkLoginAllowed(CLIENT)).resolves.toEqual({ allowed: false, retryAfterSeconds: 900 });
    });

    it('allows logins once a lock has passed', async () => {
      ddbMock.on(GetCommand, lockKey(`ip#${CLIENT}`)).resolves({ Item: { lockedUntil: NOW - 1 } });

      await expect(checkLoginAllowed(CLIENT)).resolves.toEqual({ allowed: true });
    });

    it('propagates DynamoDB errors so callers can fail closed', async () => {
      ddbMock.on(GetCommand).rejects(new Error('dynamo down'));

      await expect(checkLoginAllowed(CLIENT)).rejects.toThrow('dynamo down');
    });
  });

  describe('recordLoginFailure', () => {
    it("counts the failure for this hour on the address's and the global counter", async () => {
      await expect(recordLoginFailure(CLIENT)).resolves.toEqual({ addressLocked: false, globalLocked: false });

      const keys = ddbMock.commandCalls(UpdateCommand).map((call) => call.args[0].input.Key.pk);
      expect(keys.sort()).toEqual([`global#${HOUR}`, `ip#${CLIENT}#${HOUR}`]);
      expect(putLocks(ddbMock)).toHaveLength(0);
    });

    it('locks only the address when it reaches 10 failures in the hour', async () => {
      ddbMock.on(UpdateCommand, counterKey(`ip#${CLIENT}`)).resolves({ Attributes: { failures: 10 } });
      ddbMock.on(UpdateCommand, counterKey('global')).resolves({ Attributes: { failures: 10 } });

      await expect(recordLoginFailure(CLIENT)).resolves.toEqual({ addressLocked: true, globalLocked: false });
      expect(putLocks(ddbMock)).toEqual([
        expect.objectContaining({ pk: `ip#${CLIENT}#lock`, lockedUntil: NOW + 3600 })
      ]);
      expect(console.warn).toHaveBeenCalledWith('LOGIN_ADDRESS_LOCK', expect.objectContaining({ clientKey: CLIENT }));
    });

    it('locks everyone when all addresses together reach 100 failures in the hour', async () => {
      ddbMock.on(UpdateCommand, counterKey(`ip#${CLIENT}`)).resolves({ Attributes: { failures: 1 } });
      ddbMock.on(UpdateCommand, counterKey('global')).resolves({ Attributes: { failures: 100 } });

      await expect(recordLoginFailure(CLIENT)).resolves.toEqual({ addressLocked: false, globalLocked: true });
      expect(putLocks(ddbMock)).toEqual([
        expect.objectContaining({ pk: 'global#lock', lockedUntil: NOW + 3600 })
      ]);
      expect(console.warn).toHaveBeenCalledWith('LOGIN_GLOBAL_LOCK', expect.any(Object));
    });

    it('reads the caps from the environment', async () => {
      process.env.LOGIN_IP_FAILURES_PER_HOUR = '3';
      try {
        ddbMock.on(UpdateCommand, counterKey(`ip#${CLIENT}`)).resolves({ Attributes: { failures: 3 } });

        await expect(recordLoginFailure(CLIENT)).resolves.toEqual({ addressLocked: true, globalLocked: false });
      } finally {
        delete process.env.LOGIN_IP_FAILURES_PER_HOUR;
      }
    });
  });
});
