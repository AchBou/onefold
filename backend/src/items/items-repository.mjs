import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';
import { getLookupTableName } from '../config/env.mjs';

// Repository for vault items (Repository pattern).
//
// Reading and writing single items goes through here. Browse queries live in
// random-browse.mjs and soft delete in deletion.mjs, because those carry their own rules.
//
// An item row looks like:
//
//     {
//       id:        "<sha-256 of the file, hex>",   // primary key: the content hash
//       ext:       "jpg",
//       date:      "2026-12-01T10:00:00.000Z",
//       status:    "active",                        // or "deleted" (see deletion.mjs)
//       randomKey: 0.42,                            // shuffled browse order
//       tags:      ["beach", "family"]              // optional, sorted
//     }

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function getItemById(id) {
  const result = await db.send(new GetCommand({
    TableName: getLookupTableName(),
    Key: { id }
  }));

  return result.Item || null;
}

/**
 * Writes a brand-new item. Returns false (and writes nothing) when an item with the same
 * id already exists, for example because another upload of the same file won the race.
 */
export async function createItem(item) {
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
export async function setItemTags(id, tags) {
  const update = tags.length > 0
    ? { UpdateExpression: 'SET #tags = :tags', ExpressionAttributeValues: { ':tags': tags } }
    : { UpdateExpression: 'REMOVE #tags' };

  await db.send(new UpdateCommand({
    TableName: getLookupTableName(),
    Key: { id },
    ConditionExpression: 'attribute_exists(#id)',
    ExpressionAttributeNames: { '#id': 'id', '#tags': 'tags' },
    ...update
  }));
}

export async function deleteItemById(id) {
  const result = await db.send(new DeleteCommand({
    TableName: getLookupTableName(),
    Key: { id },
    ReturnValues: 'ALL_OLD'
  }));

  return result.Attributes || null;
}
