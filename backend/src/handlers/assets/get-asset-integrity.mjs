import { Access } from '../../auth/access.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { getPathParam } from '../../http/request.mjs';
import { badRequest, jsonResponse } from '../../http/responses.mjs';
import { isDeleted } from '../../items/deletion.mjs';
import { getItemById, toPublicItem } from '../../items/items-repository.mjs';
import { isValidImageExt, isValidImageId } from '../../items/media-rules.mjs';
import { findMissingAssets } from '../../items/storage.mjs';

/**
 * GET /api/assets/{id}/integrity
 *
 * Tells an uploader exactly what the vault holds for a file:
 *
 *     {
 *       id, metadataExists, originalExists, thumbnailExists,
 *       repairRequired,                // true when the row exists but a file is missing
 *       missing: ['thumbnail'],        // which files to upload again
 *       item                           // the stored row, when there is one
 *     }
 *
 * This answer is what lets the apps decide a local file is safe to delete, so it must be
 * exact (see apps/desktop/src/lib/functions/uploadSafety.js).
 */
export const getAssetIntegrityHandler = defineRoute({
  name: 'getAssetIntegrity',
  method: 'GET',
  access: Access.UPLOADER,
  failureMessage: 'Failed to check asset integrity',
  async handle({ event, caller }) {
    const id = getPathParam(event, 'id');
    if (!isValidImageId(id)) {
      return badRequest('Invalid image id', event);
    }

    // A deleted item counts as absent, so apps upload it again (which restores it).
    const found = await getItemById(caller.ownerId, id);
    const item = isDeleted(found) ? null : found;

    if (!item) {
      return jsonResponse(200, {
        id,
        metadataExists: false,
        originalExists: false,
        thumbnailExists: false,
        repairRequired: false,
        missing: []
      }, event);
    }

    const ext = typeof item.ext === 'string' ? item.ext.toLowerCase() : '';
    const missing = await findMissingAssets(caller.ownerId, id, isValidImageExt(ext) ? ext : null);

    return jsonResponse(200, {
      id,
      metadataExists: true,
      originalExists: !missing.includes('original'),
      thumbnailExists: !missing.includes('thumbnail'),
      repairRequired: missing.length > 0,
      missing,
      item: toPublicItem(item)
    }, event);
  }
});
