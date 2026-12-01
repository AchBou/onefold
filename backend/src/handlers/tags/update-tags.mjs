import { Access } from '../../auth/access.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { getPathParam, parseJsonBody } from '../../http/request.mjs';
import { badRequest, jsonResponse, notFound } from '../../http/responses.mjs';
import { getItemById, setItemTags } from '../../items/items-repository.mjs';
import { isValidImageId } from '../../items/media-rules.mjs';
import { applyTagChange, itemTags, MAX_TAGS_PER_ITEM, parseTagList } from '../../items/tags.mjs';

const INVALID_TAGS_MESSAGE = 'Invalid tags: use letters, digits, spaces, "-" or "_", up to 32 characters each';

function sameTags(a, b) {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

/**
 * PATCH /api/assets/{id}/tags with { add: [...], remove: [...] }
 *
 * Tagging is done from the desktop app only, so this needs a paired device. Answers the
 * item's tags after the change: { id, tags }.
 */
export const updateTagsHandler = defineRoute({
  name: 'updateTags',
  method: 'PATCH',
  access: Access.DEVICE,
  failureMessage: 'Failed to update tags',
  async handle({ event, caller }) {
    const id = getPathParam(event, 'id');
    if (!isValidImageId(id)) {
      return badRequest('Invalid image id', event);
    }

    const body = parseJsonBody(event);
    const add = parseTagList(body?.add);
    const remove = parseTagList(body?.remove);
    if (!body || !add || !remove) {
      return badRequest(INVALID_TAGS_MESSAGE, event);
    }

    const item = await getItemById(caller.ownerId, id);
    if (!item) {
      return notFound('Item not found', event);
    }

    const current = itemTags(item);
    const tags = applyTagChange(current, { add, remove });
    if (tags.length > MAX_TAGS_PER_ITEM) {
      return badRequest(`An item can have at most ${MAX_TAGS_PER_ITEM} tags`, event);
    }

    if (!sameTags(tags, current)) {
      try {
        await setItemTags(caller.ownerId, id, tags);
      } catch (error) {
        // The item was deleted between our read and our write.
        if (error?.name === 'ConditionalCheckFailedException') {
          return notFound('Item not found', event);
        }
        throw error;
      }
    }

    return jsonResponse(200, { id, tags }, event);
  }
});
