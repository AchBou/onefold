import { Access } from '../../auth/access.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { getPathParam } from '../../http/request.mjs';
import { badRequest, conflict, jsonResponse, notFound } from '../../http/responses.mjs';
import { isDeleted, listDeletedItems, restoreItem, softDeleteItem } from '../../items/deletion.mjs';
import { getItemById, toPublicItem } from '../../items/items-repository.mjs';
import { isValidImageId } from '../../items/media-rules.mjs';

// Delete, restore and the Deleted list. All three need a paired device: the phone can
// remove files from itself, but never from the vault.

/** The date until which a deleted item can still be restored, or null. */
function restorableUntil(item) {
  return item.expiresAt ? new Date(item.expiresAt * 1000).toISOString() : null;
}

/**
 * DELETE /api/assets/{id}
 *
 * Removes an item from the vault. It disappears from every app at once; its files and row
 * stay restorable for 30 days (POST /api/assets/{id}/restore). Deleting twice is harmless.
 */
export const deleteAssetHandler = defineRoute({
  name: 'deleteAsset',
  method: 'DELETE',
  access: Access.DEVICE,
  failureMessage: 'Failed to delete the item',
  async handle({ event, caller }) {
    const id = getPathParam(event, 'id');
    if (!isValidImageId(id)) {
      return badRequest('Invalid image id', event);
    }

    const item = await getItemById(caller.ownerId, id);
    if (!item) {
      return jsonResponse(200, { id, deleted: false }, event);
    }

    if (isDeleted(item)) {
      return jsonResponse(200, {
        id,
        deleted: true,
        deletedAt: item.deletedAt || null,
        restorableUntil: restorableUntil(item)
      }, event);
    }

    const result = await softDeleteItem(item);
    console.info('deleteAsset succeeded', { id });
    return jsonResponse(200, { id, deleted: true, ...result }, event);
  }
});

/** POST /api/assets/{id}/restore: undoes a delete while the old file versions still exist. */
export const restoreAssetHandler = defineRoute({
  name: 'restoreAsset',
  method: 'POST',
  access: Access.DEVICE,
  failureMessage: 'Failed to restore the item',
  async handle({ event, caller }) {
    const id = getPathParam(event, 'id');
    if (!isValidImageId(id)) {
      return badRequest('Invalid image id', event);
    }

    const item = await getItemById(caller.ownerId, id);
    if (!item) {
      return notFound('This item is gone for good', event);
    }

    if (!isDeleted(item)) {
      return jsonResponse(200, { id, restored: true, item: toPublicItem(item) }, event);
    }

    const result = await restoreItem(item);
    if (!result.restored) {
      return conflict('The deleted files are no longer available to restore', event, { missing: result.missing });
    }

    console.info('restoreAsset succeeded', { id });
    const restored = await getItemById(caller.ownerId, id);
    return jsonResponse(200, { id, restored: true, item: toPublicItem(restored) }, event);
  }
});

/** GET /api/desktop/deleted: deleted items that can still be restored, with a preview. */
export const listDeletedAssetsHandler = defineRoute({
  name: 'listDeletedAssets',
  method: 'GET',
  access: Access.DEVICE,
  failureMessage: 'Failed to list deleted items',
  async handle({ event, caller }) {
    return jsonResponse(200, { items: await listDeletedItems(caller.ownerId) }, event);
  }
});
