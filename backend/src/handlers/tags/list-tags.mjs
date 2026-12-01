import { Access } from '../../auth/access.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { jsonResponse } from '../../http/responses.mjs';
import { loadActiveItems } from '../../items/random-browse.mjs';
import { countTags, itemTags } from '../../items/tags.mjs';

/**
 * Makes a "list tags" route (Factory pattern). Answers every tag in use with its item
 * count, plus how many items exist and how many have no tags yet:
 *
 *     { tags: [{ tag: 'beach', count: 12 }], total: 340, untagged: 51 }
 */
function createListTagsRoute({ name, access, preflight = true }) {
  return defineRoute({
    name,
    method: 'GET',
    access,
    preflight,
    failureMessage: 'Failed to list tags',
    async handle({ event, caller }) {
      const items = await loadActiveItems(caller.ownerId);
      const untagged = items.filter((item) => itemTags(item).length === 0).length;

      return jsonResponse(200, { tags: countTags(items), total: items.length, untagged }, event);
    }
  });
}

/** GET /api/tags: the website, through CloudFront (same origin, so no preflight). */
export const listWebTagsHandler = createListTagsRoute({
  name: 'listWebTags',
  access: Access.WEB,
  preflight: false
});

/** GET /api/mobile/tags: the phone. */
export const listMobileTagsHandler = createListTagsRoute({
  name: 'listMobileTags',
  access: Access.PHONE
});

/** GET /api/desktop/tags: the desktop app. */
export const listDesktopTagsHandler = createListTagsRoute({
  name: 'listDesktopTags',
  access: Access.DEVICE
});
