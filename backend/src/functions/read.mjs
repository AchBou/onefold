import {
  getDesktopRandomBrowseHandler,
  getMobileRandomBrowseHandler,
  getRandomBrowseHandler
} from '../handlers/browse/get-random-browse.mjs';
import { getByIdHandler, getMobileByIdHandler } from '../handlers/get-by-id.mjs';
import { getRandomImageHandler } from '../handlers/images/get-random-image.mjs';
import { listDesktopTagsHandler, listMobileTagsHandler, listWebTagsHandler } from '../handlers/tags/list-tags.mjs';
import { createRouter } from '../http/router.mjs';

// ReadFunction: looking at the vault.
//
// - /api/...          the website (through CloudFront)
// - /api/mobile/...   the phone (session token)
// - /api/desktop/...  the desktop Watch tab (device token)
//
// Every key here must also be an HttpApi event of ReadFunction in template.yaml
// (a unit test checks they match).
export const routes = {
  // Website
  'GET /api/{id}': getByIdHandler,
  'GET /api/get-random-image': getRandomImageHandler,
  'GET /api/browse/random': getRandomBrowseHandler,
  'GET /api/tags': listWebTagsHandler,

  // Phone
  'GET /api/mobile/{id}': getMobileByIdHandler,
  'OPTIONS /api/mobile/{id}': getMobileByIdHandler,
  'GET /api/mobile/browse/random': getMobileRandomBrowseHandler,
  'OPTIONS /api/mobile/browse/random': getMobileRandomBrowseHandler,
  'GET /api/mobile/tags': listMobileTagsHandler,
  'OPTIONS /api/mobile/tags': listMobileTagsHandler,

  // Desktop
  'GET /api/desktop/browse/random': getDesktopRandomBrowseHandler,
  'OPTIONS /api/desktop/browse/random': getDesktopRandomBrowseHandler,
  'GET /api/desktop/tags': listDesktopTagsHandler,
  'OPTIONS /api/desktop/tags': listDesktopTagsHandler
};

export const handler = createRouter(routes);
