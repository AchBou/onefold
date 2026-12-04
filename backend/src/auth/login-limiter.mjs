import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';

// Wrong-passphrase limits, at two levels:
//
//   1. Per address (see client-address.mjs): one address that keeps guessing is paused on its
//      own, and everyone else can still log in. This is the limit people normally meet.
//   2. Global: a backstop for guessing spread over many addresses. It is set much higher,
//      because when it trips every login pauses, the owner's included.
//
// Each level keeps one failure counter per clock hour and, once the counter reaches its cap,
// a lock row with `lockedUntil`. All rows carry `expiresAt`, so DynamoDB removes them later.
//
// Row keys in the login attempts table:
//   global#<hour>          failures from anyone in that hour
//   global#lock            the global lock
//   ip#<client>#<hour>     failures from one address in that hour
//   ip#<client>#lock       that address's lock
const ddbDocClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const HOUR_SECONDS = 60 * 60;

function readIntEnv(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isInteger(value) && value >= 1 ? value : fallback;
}

export function getLimiterSettings() {
  return {
    tableName: process.env.LOGIN_ATTEMPTS_TABLE || '',
    perAddress: {
      failuresPerHour: readIntEnv('LOGIN_IP_FAILURES_PER_HOUR', 10),
      lockSeconds: readIntEnv('LOGIN_IP_LOCK_SECONDS', HOUR_SECONDS)
    },
    global: {
      failuresPerHour: readIntEnv('LOGIN_GLOBAL_FAILURES_PER_HOUR', 100),
      lockSeconds: readIntEnv('LOGIN_GLOBAL_LOCK_SECONDS', HOUR_SECONDS)
    }
  };
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function requireTableName(settings) {
  if (!settings.tableName) {
    throw new Error('Missing required environment variable: LOGIN_ATTEMPTS_TABLE');
  }
  return settings.tableName;
}

/** The key prefix for one level: "global" or "ip#<client>". */
function scopePrefix(clientKey) {
  return clientKey ? `ip#${clientKey}` : 'global';
}

/** Seconds left on a lock row, or 0 when there is no active lock. */
async function secondsLocked(tableName, prefix, now) {
  const result = await ddbDocClient.send(new GetCommand({
    TableName: tableName,
    Key: { pk: `${prefix}#lock` },
    ConsistentRead: true
  }));

  const lockedUntil = result.Item?.lockedUntil;
  return lockedUntil > now ? lockedUntil - now : 0;
}

/**
 * Adds one failure to a level's counter for this hour, and locks the level when the counter
 * reaches its cap. Returns true when this failure set the lock.
 */
async function countFailure(tableName, prefix, limits, now) {
  const result = await ddbDocClient.send(new UpdateCommand({
    TableName: tableName,
    Key: { pk: `${prefix}#${Math.floor(now / HOUR_SECONDS)}` },
    UpdateExpression: 'ADD failures :one SET expiresAt = :expiresAt',
    ExpressionAttributeValues: { ':one': 1, ':expiresAt': now + 2 * HOUR_SECONDS },
    ReturnValues: 'ALL_NEW'
  }));

  const failures = result.Attributes?.failures ?? 1;
  if (failures < limits.failuresPerHour) {
    return false;
  }

  const lockedUntil = now + limits.lockSeconds;
  await ddbDocClient.send(new PutCommand({
    TableName: tableName,
    Item: { pk: `${prefix}#lock`, lockedUntil, expiresAt: lockedUntil + HOUR_SECONDS }
  }));
  return true;
}

/**
 * May this address try a passphrase now?
 *
 * Returns { allowed: true } or { allowed: false, retryAfterSeconds }, using the longer of the
 * two locks. Throws if DynamoDB is unreachable; callers treat that as "not allowed" (fail
 * closed).
 *
 * @param {string} clientKey the caller's address key from clientKeyFor()
 */
export async function checkLoginAllowed(clientKey) {
  const settings = getLimiterSettings();
  const tableName = requireTableName(settings);
  const now = nowSeconds();

  const [addressWait, globalWait] = await Promise.all([
    secondsLocked(tableName, scopePrefix(clientKey), now),
    secondsLocked(tableName, scopePrefix(null), now)
  ]);

  const retryAfterSeconds = Math.max(addressWait, globalWait);
  return retryAfterSeconds > 0 ? { allowed: false, retryAfterSeconds } : { allowed: true };
}

/**
 * Records a wrong passphrase from this address, on both levels.
 * Returns { addressLocked, globalLocked } so callers and tests can see which cap tripped.
 *
 * @param {string} clientKey the caller's address key from clientKeyFor()
 */
export async function recordLoginFailure(clientKey) {
  const settings = getLimiterSettings();
  const tableName = requireTableName(settings);
  const now = nowSeconds();

  const [addressLocked, globalLocked] = await Promise.all([
    countFailure(tableName, scopePrefix(clientKey), settings.perAddress, now),
    countFailure(tableName, scopePrefix(null), settings.global, now)
  ]);

  // The client key is a hash, so logging it does not reveal the address.
  if (addressLocked) {
    console.warn('LOGIN_ADDRESS_LOCK', { clientKey, lockSeconds: settings.perAddress.lockSeconds });
  }
  if (globalLocked) {
    console.warn('LOGIN_GLOBAL_LOCK', { lockSeconds: settings.global.lockSeconds });
  }

  return { addressLocked, globalLocked };
}
