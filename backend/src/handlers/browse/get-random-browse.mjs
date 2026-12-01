import { Access } from '../../auth/access.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { getQueryParam } from '../../http/request.mjs';
import { badRequest, jsonResponse } from '../../http/responses.mjs';
import { withMediaKeys, withSignedMediaLinks } from '../../items/media-links.mjs';
import { fetchRandomBrowsePage, parseRandomBrowseLimit } from '../../items/random-browse.mjs';
import { parseTagFilter } from '../../items/tags.mjs';

/**
 * Makes a "browse the shuffled feed" route (Factory pattern).
 *
 * The website, the phone and the desktop Watch tab all show the same feed. They differ only
 * in who may call and how each item is presented:
 *
 * - The website loads media through CloudFront with its cookies, so items carry file keys.
 * - The apps have no cookies, so each item gets short-lived signed S3 links.
 *
 * Query: ?limit=1..48 &cursor=<from the previous page> &tags=a,b | &untagged=1
 */
function createRandomBrowseRoute({ name, access, preflight = true, presentItem }) {
  return defineRoute({
    name,
    method: 'GET',
    access,
    preflight,
    failureMessage: 'Failed to browse random images',
    async handle({ event, caller }) {
      const limit = parseRandomBrowseLimit(getQueryParam(event, 'limit'));
      if (limit == null) {
        return badRequest('Invalid limit. Expected an integer between 1 and 48.', event);
      }

      const filter = parseTagFilter(event?.queryStringParameters);
      if (!filter) {
        return badRequest('Invalid tag filter', event);
      }

      const page = await fetchRandomBrowsePage(caller.ownerId, getQueryParam(event, 'cursor'), limit, filter);
      if (!page) {
        return badRequest('Invalid cursor', event);
      }

      const items = await Promise.all(page.items.map(presentItem));
      return jsonResponse(200, { ...page, items }, event);
    }
  });
}

/** GET /api/browse/random: the website. */
export const getRandomBrowseHandler = createRandomBrowseRoute({
  name: 'getRandomBrowse',
  access: Access.WEB,
  preflight: false,
  presentItem: withMediaKeys
});

/** GET /api/mobile/browse/random: the phone. */
export const getMobileRandomBrowseHandler = createRandomBrowseRoute({
  name: 'getMobileRandomBrowse',
  access: Access.PHONE,
  presentItem: withSignedMediaLinks
});

/** GET /api/desktop/browse/random: the desktop Watch tab. */
export const getDesktopRandomBrowseHandler = createRandomBrowseRoute({
  name: 'getDesktopRandomBrowse',
  access: Access.DEVICE,
  presentItem: withSignedMediaLinks
});
