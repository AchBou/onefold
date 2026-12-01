// Who owns what in the vault.
//
// Every item, file and device belongs to an owner, and every read or write names one:
//
//   DynamoDB items    key { ownerId, id }
//   S3 files          u/<ownerId>/files/...  and  u/<ownerId>/thumbnails/...
//   devices           { deviceId, ownerId, ... }
//
// A self-hosted vault has one person in it today, so everything belongs to DEFAULT_OWNER_ID.
// Because the owner is already part of every key, a vault can hold several people later
// without moving any data.

/** The vault's single owner for now. */
export const DEFAULT_OWNER_ID = 'owner';

// Lowercase letters, digits and "-": safe inside S3 keys and CloudFront paths.
const OWNER_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function isValidOwnerId(ownerId) {
  return typeof ownerId === 'string' && OWNER_ID_PATTERN.test(ownerId);
}

/**
 * Returns the owner id, or throws. Called wherever an owner goes into a key, so a bad value
 * (for example "../other") can never build a path outside its owner's folder.
 */
export function requireOwnerId(ownerId) {
  if (!isValidOwnerId(ownerId)) {
    throw new Error(`Invalid owner id: ${JSON.stringify(ownerId)}`);
  }
  return ownerId;
}
