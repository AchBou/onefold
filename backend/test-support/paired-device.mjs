import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { createDeviceToken } from '../src/devices/device-tokens.mjs';

// A paired desktop device for handler tests.
//
// Usage, after `ddbMock.reset()` in beforeEach:
//
//     allowPairedDevice(ddbMock);
//     await someHandler({ httpMethod: 'GET', headers: deviceHeaders });

const { deviceId, token, secretHash } = createDeviceToken();

export const TEST_DEVICE = Object.freeze({
  deviceId,
  ownerId: 'owner',
  name: 'Test PC',
  secretHash,
  pairedAt: '2026-01-01T00:00:00.000Z',
  // Recent, so the auth check does not try to refresh it during the test.
  lastUsedAt: new Date().toISOString()
});

/** The value of the Authorization header a paired device sends. */
export const DEVICE_AUTHORIZATION = `Bearer ${token}`;

/** Ready-made headers for a request from the paired device. */
export const deviceHeaders = Object.freeze({ authorization: DEVICE_AUTHORIZATION });

/** Makes the devices table answer with TEST_DEVICE when asked for it. */
export function allowPairedDevice(ddbMock) {
  ddbMock
    .on(GetCommand, { TableName: process.env.DEVICES_TABLE, Key: { deviceId } })
    .resolves({ Item: { ...TEST_DEVICE, lastUsedAt: new Date().toISOString() } });
}

/**
 * Input matcher for reads of the items table. Use it as `ddbMock.on(GetCommand, ITEMS_TABLE)`
 * in tests that also call as the paired device, so item reads and the device lookup each
 * get their own answer.
 */
export const ITEMS_TABLE = Object.freeze({ TableName: process.env.LOOKUP_TABLE });
