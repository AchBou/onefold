import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';
import { getDevicesTableName } from '../config/env.mjs';

// Repository for paired devices (Repository pattern).
//
// This is the only file that knows devices live in DynamoDB. Everything else calls these
// functions with plain objects, so the storage could change without touching the rest.
//
// A device row looks like:
//
//     {
//       deviceId:   "3f9a0c1d2e4b5a69",
//       ownerId:    "owner",              // the vault's single user today
//       name:       "Office PC",
//       secretHash: "<sha-256 hex>",      // never the token itself
//       pairedAt:   "2026-12-01T10:00:00.000Z",
//       lastUsedAt: "2026-12-01T10:00:00.000Z"
//     }

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

/** The vault has one user for now. Rows still record it, so more users can come later. */
export const DEFAULT_OWNER_ID = 'owner';

/** How often lastUsedAt is refreshed. Writing it on every request would cost for nothing. */
const LAST_USED_REFRESH_MS = 60 * 60 * 1000;

export async function saveDevice(device) {
  await db.send(new PutCommand({
    TableName: getDevicesTableName(),
    Item: device,
    // Ids are random, but never overwrite an existing device by accident.
    ConditionExpression: 'attribute_not_exists(deviceId)'
  }));
}

export async function findDevice(deviceId) {
  const result = await db.send(new GetCommand({
    TableName: getDevicesTableName(),
    Key: { deviceId }
  }));

  return result.Item || null;
}

/** Every paired device, newest first, without their secret hashes. */
export async function listDevices() {
  const devices = [];
  let startKey;

  // A vault has a handful of devices, so a scan is fine. The loop follows pagination anyway.
  do {
    const page = await db.send(new ScanCommand({
      TableName: getDevicesTableName(),
      ExclusiveStartKey: startKey
    }));
    devices.push(...(page.Items || []));
    startKey = page.LastEvaluatedKey;
  } while (startKey);

  return devices
    .map(toPublicDevice)
    .sort((a, b) => String(b.pairedAt).localeCompare(String(a.pairedAt)));
}

/** Removes a device, which signs it out at once. Returns true if it existed. */
export async function deleteDevice(deviceId) {
  const result = await db.send(new DeleteCommand({
    TableName: getDevicesTableName(),
    Key: { deviceId },
    ReturnValues: 'ALL_OLD'
  }));

  return Boolean(result.Attributes);
}

/** Records that a device was just used, at most once an hour. Never fails the request. */
export async function markDeviceUsed(device, now = new Date()) {
  const lastUsed = Date.parse(device.lastUsedAt || 0);
  if (now.getTime() - lastUsed < LAST_USED_REFRESH_MS) {
    return;
  }

  try {
    await db.send(new UpdateCommand({
      TableName: getDevicesTableName(),
      Key: { deviceId: device.deviceId },
      UpdateExpression: 'SET lastUsedAt = :now',
      ConditionExpression: 'attribute_exists(deviceId)',
      ExpressionAttributeValues: { ':now': now.toISOString() }
    }));
  } catch (error) {
    console.warn('Could not update device lastUsedAt', { deviceId: device.deviceId, error: error?.name });
  }
}

/** A device as clients may see it: everything except the secret hash. */
export function toPublicDevice(device) {
  const { secretHash, ...visible } = device;
  return visible;
}
