import { Access } from '../../auth/access.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { jsonResponse, notFound } from '../../http/responses.mjs';
import { withMediaKeys } from '../../items/media-links.mjs';
import { pickRandomItem } from '../../items/random-browse.mjs';

/** GET /api/get-random-image: one random item for the website, as { id, ext, fileKey, thumbnailKey }. */
export const getRandomImageHandler = defineRoute({
  name: 'getRandomImage',
  method: 'GET',
  access: Access.WEB,
  preflight: false,
  failureMessage: 'Error getting random image. Please try again later.',
  async handle({ event, caller }) {
    const item = await pickRandomItem(caller.ownerId);
    if (!item) {
      return notFound('No active images found', event);
    }

    const { id, ext, fileKey, thumbnailKey } = withMediaKeys(item);
    return jsonResponse(200, { id, ext, fileKey, thumbnailKey }, event);
  }
});
