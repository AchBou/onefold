import { Access } from '../auth/access.mjs';
import { defineRoute } from '../http/define-route.mjs';
import { getRequestPath, parseJsonBody } from '../http/request.mjs';
import { badRequest, conflict, jsonResponse, serverError } from '../http/responses.mjs';
import { isDeleted, reactivateItem } from '../items/deletion.mjs';
import { createItem, getItemById, setItemTags, toPublicItem } from '../items/items-repository.mjs';
import { isValidImageExt, isValidImageId } from '../items/media-rules.mjs';
import { findMissingAssets } from '../items/storage.mjs';
import { applyTagChange, itemTags, MAX_TAGS_PER_ITEM, parseTagList } from '../items/tags.mjs';

const INVALID_TAGS_MESSAGE = 'Invalid tags: use letters, digits, spaces, "-" or "_", up to 32 characters each';
const DIFFERENT_EXT_MESSAGE = 'Image id is already registered with a different extension';

/**
 * POST /api with { id, ext, date?, tags? }
 *
 * Registers an uploaded file in the vault. This is the last step of an upload:
 *
 *   1. the app asks for signed upload URLs   (POST /api/uploads/sign)
 *   2. the app uploads the original and the thumbnail straight to S3
 *   3. the app registers the item here
 *
 * What happens depends on what the vault already has:
 *
 * | The vault has…              | Result                                               |
 * |-----------------------------|------------------------------------------------------|
 * | nothing                     | a new item, but only if both files are in S3 (409)   |
 * | the item                    | the item unchanged, plus any new tags (safe retries) |
 * | the item, deleted           | the item comes back, keeping its old tags            |
 */
export const putItemHandler = defineRoute({
  name: 'putItem',
  method: 'POST',
  access: Access.UPLOADER,
  failureMessage: 'Failed to write item',
  async handle({ event, caller }) {
    const path = getRequestPath(event) || '/api/';

    // --- Read and check the request ---------------------------------------------------
    const body = parseJsonBody(event);
    if (!body) {
      return badRequest('Invalid JSON body', event);
    }

    const { id, ext } = body;
    if (!isValidImageId(id)) {
      return badRequest('Invalid image id', event);
    }
    if (!isValidImageExt(ext)) {
      return badRequest('Invalid image extension', event);
    }

    const tags = parseTagList(body.tags, MAX_TAGS_PER_ITEM);
    if (!tags) {
      return badRequest(INVALID_TAGS_MESSAGE, event);
    }
    // Tagging is a desktop feature; the phone only shows tags.
    if (tags.length > 0 && caller.kind !== 'device') {
      return badRequest('Tags can only be set from the desktop app', event);
    }

    // --- The item already exists ------------------------------------------------------
    const { ownerId } = caller;
    const existing = await getItemById(ownerId, id);
    if (existing && !isDeleted(existing)) {
      return respondWithExisting(existing, ext, tags, event);
    }

    // --- Both files must be in S3 before anything is written ---------------------------
    // Otherwise browse could list an item whose files are missing.
    const missing = await findMissingAssets(ownerId, id, ext);
    if (missing.length > 0) {
      console.warn('putItem refused: uploads missing', { path, id, ext, missing });
      return conflict('Upload the original and thumbnail before registering the item', event, { missing });
    }

    // --- The item was deleted: uploading it again brings it back -----------------------
    if (existing) {
      return restoreDeletedItem(existing, ext, tags, event, path);
    }

    // --- A brand-new item ----------------------------------------------------------------
    return createNewItem({ ownerId, id, ext, date: body.date, tags }, event, path);
  }
});

/**
 * Answers with an item that is already in the vault, first adding any requested tags it
 * does not have yet. Metadata never changes after creation, so retries are harmless.
 */
async function respondWithExisting(existing, ext, tags, event) {
  if (existing.ext !== ext) {
    return badRequest(DIFFERENT_EXT_MESSAGE, event);
  }

  const current = itemTags(existing);
  const merged = applyTagChange(current, { add: tags });
  if (merged.length === current.length) {
    return jsonResponse(200, toPublicItem(existing), event);
  }
  if (merged.length > MAX_TAGS_PER_ITEM) {
    return badRequest(`An item can have at most ${MAX_TAGS_PER_ITEM} tags`, event);
  }

  await setItemTags(existing.ownerId, existing.id, merged);
  return jsonResponse(200, toPublicItem({ ...existing, tags: merged }), event);
}

/** Brings a deleted item back, keeping its old tags plus any new ones. */
async function restoreDeletedItem(existing, ext, tags, event, path) {
  if (existing.ext !== ext) {
    return badRequest(DIFFERENT_EXT_MESSAGE, event);
  }

  const merged = applyTagChange(itemTags(existing), { add: tags });
  await reactivateItem(existing.ownerId, existing.id, merged.length > 0 ? merged : null);
  console.info('putItem restored a deleted item', { path, id: existing.id });

  // The answer shows the item as it is now: active, without the deletion fields.
  const { deletedAt, expiresAt, ...rest } = toPublicItem(existing);
  return jsonResponse(200, {
    ...rest,
    status: 'active',
    ...(merged.length > 0 ? { tags: merged } : {})
  }, event);
}

/** Writes a new item. If another upload of the same file got there first, answers with that. */
async function createNewItem({ ownerId, id, ext, date, tags }, event, path) {
  const item = {
    ownerId,
    id,
    ext,
    date: date || new Date().toISOString(),
    status: 'active',          // browse only lists active items
    randomKey: Math.random(),  // its place in the shuffled feed
    ...(tags.length > 0 ? { tags: applyTagChange([], { add: tags }) } : {})
  };

  const created = await createItem(item);
  if (created) {
    console.info('putItem succeeded', { path, id, ext });
    return jsonResponse(200, toPublicItem(item), event);
  }

  // Another request registered the same id between our read and our write.
  const winner = await getItemById(ownerId, id);
  if (!winner) {
    return serverError('Failed to resolve existing item', event);
  }
  return respondWithExisting(winner, ext, tags, event);
}
