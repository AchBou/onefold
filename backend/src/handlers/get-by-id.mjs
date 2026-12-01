import { Access } from '../auth/access.mjs';
import { defineRoute } from '../http/define-route.mjs';
import { getPathParam } from '../http/request.mjs';
import { badRequest, jsonResponse, notFound } from '../http/responses.mjs';
import { isDeleted } from '../items/deletion.mjs';
import { getItemById } from '../items/items-repository.mjs';
import { withSignedMediaLinks } from '../items/media-links.mjs';
import { isValidImageId } from '../items/media-rules.mjs';

/** Loads an item, treating a deleted one as missing: it is gone for every app. */
async function findVisibleItem(id) {
  const item = await getItemById(id);
  return isDeleted(item) ? null : item;
}

/**
 * GET /api/{id}: one item for the website.
 *
 * The website treats a `null` body as "not found", so this answers 200 with null rather
 * than 404 (older website builds rely on it).
 */
export const getByIdHandler = defineRoute({
  name: 'getById',
  method: 'GET',
  access: Access.WEB,
  preflight: false,
  failureMessage: 'Failed to get item',
  async handle({ event }) {
    const id = getPathParam(event, 'id');
    if (!isValidImageId(id)) {
      return badRequest('Invalid image id', event);
    }

    return jsonResponse(200, await findVisibleItem(id), event);
  }
});

/** GET /api/mobile/{id}: one item for the phone, with signed media links. */
export const getMobileByIdHandler = defineRoute({
  name: 'getMobileById',
  method: 'GET',
  access: Access.PHONE,
  failureMessage: 'Failed to get item',
  async handle({ event }) {
    const id = getPathParam(event, 'id');
    if (!isValidImageId(id)) {
      return badRequest('Invalid image id', event);
    }

    const item = await findVisibleItem(id);
    if (!item) {
      return notFound('Media was not found', event);
    }

    return jsonResponse(200, await withSignedMediaLinks(item), event);
  }
});
