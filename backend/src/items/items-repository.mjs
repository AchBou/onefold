import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';
import { getLookupTableName } from '../config/env.mjs';
import { requireOwnerId } from '../config/owners.mjs';

// Repository for vault items (Repository pattern).
//
// Reading and writing single items goes through here. Browse queries live in
// random-browse.mjs and soft delete in deletion.mjs, because those carry their own rules.
//
// The table key is { ownerId, id }: the owner first, then the content hash. So every read
// names its owner, and two people uploading the same photo get two separate items.
//
// An item row looks like:
//
//     {
//       ownerId:   "owner",                        // partition key (see config/owners.mjs)
//       id:        "<sha-256 of the file, hex>",   // sort key: the content hash
//       ext:       "jpg",
//       date:      "2026-12-01T10:00:00.000Z",
//       status:    "active",                        // or "deleted" (see deletion.mjs)
//       randomKey: 0.42,                            // kept for older readers
//       tags:      ["beach", "family"]              // optional, sorted
//     }

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

/**
 * Index for "all items of one owner with one status" (key: ownerId + status). Browse reads
 * the active items through it, the Deleted view the deleted ones.
 */
export const OWNER_STATUS_INDEX = 'OwnerStatusIndex';

/** An item as clients see it: everything except the owner. */
export function toPublicItem(item) {
  if (!item) return item;
  const { ownerId, ...visible } = item;
  return visible;
}

/** The table key of one item. */
export function itemKey(ownerId, id) {
  return { ownerId: requireOwnerId(ownerId), id };
}

export async function getItemById(ownerId, id) {
  const result = await db.send(new GetCommand({
    TableName: getLookupTableName(),
    Key: itemKey(ownerId, id)
  }));

  return result.Item || null;
}

/**
 * Writes a brand-new item (it must carry ownerId and id). Returns false, and writes nothing,
 * when that owner already has the item, for example because another upload won the race.
 */
export async function createItem(item) {
  requireOwnerId(item.ownerId);
  try {
    await db.send(new PutCommand({
      TableName: getLookupTableName(),
      Item: item,
      ConditionExpression: 'attribute_not_exists(#id)',
      ExpressionAttributeNames: { '#id': 'id' }
    }));
    return true;
  } catch (error) {
    if (error?.name === 'ConditionalCheckFailedException') {
      return false;
    }
    throw error;
  }
}

/** Replaces an existing item's tags; no tags removes the attribute. Fails if the item is gone. */
export async function setItemTags(ownerId, id, tags) {
  const update = tags.length > 0
    ? { UpdateExpression: 'SET #tags = :tags', ExpressionAttributeValues: { ':tags': tags } }
    : { UpdateExpression: 'REMOVE #tags' };

  await db.send(new UpdateCommand({
    TableName: getLookupTableName(),
    Key: itemKey(ownerId, id),
    ConditionExpression: 'attribute_exists(#id)',
    ExpressionAttributeNames: { '#id': 'id', '#tags': 'tags' },
    ...update
  }));
}

export async function deleteItemById(ownerId, id) {
  const result = await db.send(new DeleteCommand({
    TableName: getLookupTableName(),
    Key: itemKey(ownerId, id),
    ReturnValues: 'ALL_OLD'
  }));

  return result.Attributes || null;
}
