import { jest } from '@jest/globals';
import { mockClient } from 'aws-sdk-client-mock';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';
import { issueMobileReadToken } from '../../../src/auth/mobile-session-tokens.mjs';
import { parseDeviceToken, secretMatches } from '../../../src/devices/device-tokens.mjs';
import { deleteAssetHandler } from '../../../src/handlers/assets/delete-asset.mjs';
import { listDevicesHandler, revokeDeviceHandler } from '../../../src/handlers/devices/manage-devices.mjs';
import { cleanDeviceName, pairDeviceHandler } from '../../../src/handlers/devices/pair-device.mjs';
import { allowPairedDevice, deviceHeaders, TEST_DEVICE } from '../../../test-support/paired-device.mjs';

const ddbMock = mockClient(DynamoDBDocumentClient);
const DEVICES = { TableName: process.env.DEVICES_TABLE };

function pair(body) {
  return pairDeviceHandler({ httpMethod: 'POST', body: JSON.stringify(body) });
}

describe('device pairing and management', () => {
  beforeEach(() => {
    ddbMock.reset();
    // The login limiter reads its counters with GetCommand: no lock, no failures.
    ddbMock.on(GetCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({ Attributes: { failures: 1 } });
    ddbMock.on(PutCommand).resolves({});
    allowPairedDevice(ddbMock);
    jest.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('POST /auth/devices', () => {
    it('pairs a device with the passphrase and stores only the token hash', async () => {
      const result = await pair({ code: process.env.READ_ACCESS_CODE, name: '  Office   PC ' });

      expect(result.statusCode).toBe(201);
      const { device, token } = JSON.parse(result.body);
      expect(device).toEqual(expect.objectContaining({ name: 'Office PC', ownerId: 'owner' }));
      expect(device).not.toHaveProperty('secretHash');

      const saved = ddbMock.commandCalls(PutCommand)[0].args[0].input;
      expect(saved.TableName).toBe(process.env.DEVICES_TABLE);
      expect(saved.Item.deviceId).toBe(device.deviceId);
      expect(JSON.stringify(saved.Item)).not.toContain(token);
      expect(secretMatches(parseDeviceToken(token).secret, saved.Item.secretHash)).toBe(true);
    });

    it('refuses a wrong passphrase, counts the failure and saves nothing', async () => {
      const result = await pair({ code: 'wrong', name: 'Office PC' });

      expect(result.statusCode).toBe(401);
      expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(2); // per-address and global counters
      expect(ddbMock.commandCalls(PutCommand)).toHaveLength(0);
    });

    it('needs a device name', async () => {
      expect((await pair({ code: process.env.READ_ACCESS_CODE })).statusCode).toBe(400);
      expect((await pair({ code: process.env.READ_ACCESS_CODE, name: 'x'.repeat(61) })).statusCode).toBe(400);
    });

    it('cleans up device names', () => {
      expect(cleanDeviceName('  My \n laptop ')).toBe('My laptop');
      expect(cleanDeviceName('   ')).toBeNull();
      expect(cleanDeviceName(42)).toBeNull();
    });
  });

  describe('device tokens on other routes', () => {
    const callDelete = (headers) => deleteAssetHandler({
      httpMethod: 'DELETE',
      headers,
      pathParameters: { id: 'a'.repeat(64) }
    });

    it('accepts the paired device', async () => {
      expect((await callDelete(deviceHeaders)).statusCode).toBe(200);
    });

    it('refuses a removed (unknown) device', async () => {
      ddbMock.on(GetCommand, DEVICES).resolves({});

      expect((await callDelete(deviceHeaders)).statusCode).toBe(401);
    });

    it('refuses a token whose secret does not match', async () => {
      const forged = `${deviceHeaders.authorization.slice(0, -4)}AAAA`;

      expect((await callDelete({ authorization: forged })).statusCode).toBe(401);
    });

    it('refuses a phone session where a device is required', async () => {
      const { token } = await issueMobileReadToken();

      expect((await callDelete({ authorization: `Bearer ${token}` })).statusCode).toBe(401);
    });
  });

  describe('GET /api/devices', () => {
    it("lists the owner's devices without secrets and marks the current one", async () => {
      const other = { deviceId: 'b'.repeat(16), ownerId: 'owner', name: 'Laptop', secretHash: 'x', pairedAt: '2026-02-01T00:00:00.000Z' };
      const someoneElses = { deviceId: 'c'.repeat(16), ownerId: 'someone-else', name: 'Not mine', secretHash: 'y', pairedAt: '2026-03-01T00:00:00.000Z' };
      ddbMock.on(ScanCommand).resolves({ Items: [TEST_DEVICE, other, someoneElses] });

      const result = await listDevicesHandler({ httpMethod: 'GET', headers: deviceHeaders });

      expect(result.statusCode).toBe(200);
      const { devices } = JSON.parse(result.body);
      expect(devices.map((device) => device.name)).toEqual(['Laptop', 'Test PC']); // newest first
      expect(devices.find((device) => device.current).deviceId).toBe(TEST_DEVICE.deviceId);
      expect(JSON.stringify(devices)).not.toContain('secretHash');
    });
  });

  describe('DELETE /api/devices/{deviceId}', () => {
    it('removes a device', async () => {
      ddbMock.on(DeleteCommand).resolves({ Attributes: TEST_DEVICE });

      const result = await revokeDeviceHandler({
        httpMethod: 'DELETE',
        headers: deviceHeaders,
        pathParameters: { deviceId: TEST_DEVICE.deviceId }
      });

      expect(result.statusCode).toBe(200);
      expect(JSON.parse(result.body)).toEqual({ deviceId: TEST_DEVICE.deviceId, removed: true });
      expect(ddbMock.commandCalls(DeleteCommand)[0].args[0].input.Key).toEqual({ deviceId: TEST_DEVICE.deviceId });
    });

    it("leaves another owner's device alone", async () => {
      // DynamoDB refuses the delete because the row's ownerId does not match.
      ddbMock.on(DeleteCommand).rejects(Object.assign(new Error('no'), { name: 'ConditionalCheckFailedException' }));

      const result = await revokeDeviceHandler({
        httpMethod: 'DELETE',
        headers: deviceHeaders,
        pathParameters: { deviceId: 'c'.repeat(16) }
      });

      expect(result.statusCode).toBe(200);
      expect(JSON.parse(result.body).removed).toBe(false);
      expect(ddbMock.commandCalls(DeleteCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ':ownerId': 'owner' });
    });

    it('rejects a malformed device id', async () => {
      const result = await revokeDeviceHandler({
        httpMethod: 'DELETE',
        headers: deviceHeaders,
        pathParameters: { deviceId: '../everything' }
      });

      expect(result.statusCode).toBe(400);
    });
  });
});
