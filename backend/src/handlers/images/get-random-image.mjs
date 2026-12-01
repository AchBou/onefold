import { Access } from '../../auth/access.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { jsonResponse, notFound } from '../../http/responses.mjs';
import { pickRandomItem } from '../../items/random-browse.mjs';

/** GET /api/get-random-image: one random item for the website, as { id, ext }. */
export const getRandomImageHandler = defineRoute({
  name: 'getRandomImage',
  method: 'GET',
  access: Access.WEB,
  preflight: false,
  failureMessage: 'Error getting random image. Please try again later.',
  async handle({ event }) {
    const item = await pickRandomItem();
    if (!item) {
      return notFound('No active images found', event);
    }

    return jsonResponse(200, { id: item.id, ext: item.ext }, event);
  }
});
