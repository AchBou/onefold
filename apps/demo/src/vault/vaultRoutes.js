import { Access, identifyCaller } from './callers.js';
import { DEMO_PASSPHRASE } from './config.js';
import { announce } from './events.js';
import { hexToBase64, isItemId } from './hashing.js';
import { json, problem, readJson, Router } from './http.js';
import {
  applyTagChange, countTags, decodeCursor, isValidExt, itemTags, MIME_BY_EXT, matchesTagFilter,
  originalKey, pageOfShuffle, parseLimit, parseTagFilter, parseTagList, thumbnailKey
} from './rules.js';
import * as store from './vaultStore.js';

// The pretend vault's API: the same routes, request checks and answers as the real one
// (backend/template.yaml and backend/src/handlers), backed by the browser database.
//
// Each route names who may call it (an Access list) and gets the caller, like the real
// backend's defineRoute().

/**
 * Wraps a handler with its caller check (Decorator pattern).
 * @param {readonly string[]} access
 * @param {(context: import('./http.js').RouteContext & { caller: import('./callers.js').Caller }) => Promise<Response>} handle
 * @returns {import('./http.js').RouteHandler}
 */
function guarded(access, handle) {
  return async (context) => {
    const caller = await identifyCaller(context.request, access);
    if (!caller) return problem(401, 'Unauthorized');
    return handle({ ...context, caller });
  };
}

// --- How items are shown -----------------------------------------------------------------

/** A full URL for a stored file, under the site the demo is served from. @param {string} key */
function fileUrl(key) {
  return new URL(key, self.registration.scope).href;
}

/** For the website: the item with the paths of its files. @param {store.Item} item */
function forWebsite(item) {
  return { ...item, fileKey: originalKey(item.id, item.ext), thumbnailKey: thumbnailKey(item.id) };
}

/** For the apps: the item with links to its files (signed S3 links on a real vault). @param {store.Item} item */
function forApps(item) {
  return { ...item, fileUrl: fileUrl(originalKey(item.id, item.ext)), thumbnailUrl: fileUrl(thumbnailKey(item.id)) };
}

// --- Shared route bodies -----------------------------------------------------------------

/** GET …/browse/random for one kind of client. @param {(item: store.Item) => object} present */
function browseRoute(present) {
  return async ({ url }) => {
    const limit = parseLimit(url.searchParams.get('limit'));
    if (limit == null) return problem(400, 'Invalid limit. Expected an integer between 1 and 48.');
    const filter = parseTagFilter(url.searchParams);
    if (!filter) return problem(400, 'Invalid tag filter');
    const state = decodeCursor(url.searchParams.get('cursor'));
    if (!state) return problem(400, 'Invalid cursor');

    const matching = (await store.activeItems()).filter((item) => matchesTagFilter(item, filter));
    const page = pageOfShuffle(matching, state, limit, () => crypto.randomUUID().slice(0, 12));
    return json(200, { ...page, items: page.items.map(present) });
  };
}

/** GET …/tags: every tag with its count, plus totals. */
async function listTags() {
  const items = await store.activeItems();
  const untagged = items.filter((item) => itemTags(item).length === 0).length;
  return json(200, { tags: countTags(items), total: items.length, untagged });
}

/** An item unless it is missing or deleted (deleted items are gone for every app). @param {string} id */
async function visibleItem(id) {
  const item = await store.getItem(id);
  return item && item.status === 'active' ? item : null;
}

// --- The routes --------------------------------------------------------------------------

export const vaultRouter = new Router()

  // ---- Login and setup (no caller check: the passphrase or nothing is needed) ----

  .add('GET', '/auth/vault', () => json(200, { service: 'onefold', apiVersion: 1 }))

  .add('POST', '/auth/devices', async ({ request }) => {
    const body = await readJson(request);
    if (body?.code !== DEMO_PASSPHRASE) return problem(401, 'Unauthorized');
    const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : 'New PC';
    const device = await store.addDevice(name);
    return json(201, { device: store.toPublicDevice(device), token: device.token });
  })

  .add('POST', '/auth/mobile/session', async ({ request }) => {
    const body = await readJson(request);
    if (body?.code !== DEMO_PASSPHRASE) return problem(401, 'Unauthorized');
    return json(200, await store.createPhoneSession());
  })

  // The website's login form. The demo website is open, so this only sends it on.
  .add('POST', '/auth/session', async ({ request }) => {
    const form = await request.formData().catch(() => null);
    const next = String(form?.get('next') || '/');
    const location = next.startsWith('/') && !next.startsWith('//') ? next : '/';
    return new Response(null, { status: 303, headers: { Location: location } });
  })

  // ---- Reading (more specific paths first: "/api/tags" before "/api/:id") ----

  .add('GET', '/api/browse/random', guarded(Access.WEB, browseRoute(forWebsite)))
  .add('GET', '/api/mobile/browse/random', guarded(Access.PHONE, browseRoute(forApps)))
  .add('GET', '/api/desktop/browse/random', guarded(Access.DEVICE, browseRoute(forApps)))

  .add('GET', '/api/tags', guarded(Access.WEB, listTags))
  .add('GET', '/api/mobile/tags', guarded(Access.PHONE, listTags))
  .add('GET', '/api/desktop/tags', guarded(Access.DEVICE, listTags))

  .add('GET', '/api/get-random-image', guarded(Access.WEB, async () => {
    const items = await store.activeItems();
    if (items.length === 0) return problem(404, 'No active images found');
    const { id, ext, fileKey, thumbnailKey: thumb } = forWebsite(items[Math.floor(Math.random() * items.length)]);
    return json(200, { id, ext, fileKey, thumbnailKey: thumb });
  }))

  .add('GET', '/api/desktop/deleted', guarded(Access.DEVICE, async () => {
    return json(200, { items: (await store.deletedItems()).map(forApps) });
  }))

  .add('GET', '/api/devices', guarded(Access.DEVICE, async ({ caller }) => {
    const currentId = caller.kind === 'device' ? caller.device.deviceId : '';
    const devices = (await store.listDevices()).map((device) => ({
      ...store.toPublicDevice(device),
      current: device.deviceId === currentId
    }));
    return json(200, { devices });
  }))

  .add('GET', '/api/mobile/:id', guarded(Access.PHONE, async ({ params }) => {
    if (!isItemId(params.id)) return problem(400, 'Invalid image id');
    const item = await visibleItem(params.id);
    return item ? json(200, forApps(item)) : problem(404, 'Media was not found');
  }))

  // The website treats a null body as "not found", so this answers 200 with null.
  .add('GET', '/api/:id', guarded(Access.WEB, async ({ params }) => {
    if (!isItemId(params.id)) return problem(400, 'Invalid image id');
    const item = await visibleItem(params.id);
    return json(200, item ? forWebsite(item) : null);
  }))

  // ---- Uploading ----

  .add('POST', '/api/uploads/sign', guarded(Access.UPLOADER, async ({ request }) => {
    const body = await readJson(request);
    if (!body) return problem(400, 'Invalid JSON body');
    const { path, id, ext, contentType, sizeBytes } = body;

    if (path !== 'files' && path !== 'thumbnails') return problem(400, 'Invalid upload path');
    if (!isItemId(id)) return problem(400, 'Invalid image id');
    if (!isValidExt(ext)) return problem(400, 'Invalid image extension');
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) return problem(400, 'Invalid upload size');

    const isThumbnail = path === 'thumbnails';
    const expectedType = isThumbnail ? 'image/jpeg' : MIME_BY_EXT[ext.toLowerCase()];
    if (contentType !== expectedType) return problem(400, 'Content type does not match upload extension');

    const key = isThumbnail ? thumbnailKey(id) : originalKey(id, ext);
    /** @type {Record<string, string>} */
    const headers = { 'Content-Type': expectedType };
    // Originals must hash to their id: the pretend bucket checks this header, like S3 does.
    if (!isThumbnail) headers['x-amz-checksum-sha256'] = hexToBase64(id);

    return json(200, { uploadUrl: `${fileUrl(key)}?X-Demo-Upload=1`, key, headers });
  }))

  .add('POST', '/api', guarded(Access.UPLOADER, async ({ request, caller }) => {
    const body = await readJson(request);
    if (!body) return problem(400, 'Invalid JSON body');
    const { id, ext } = body;
    if (!isItemId(id)) return problem(400, 'Invalid image id');
    if (!isValidExt(ext)) return problem(400, 'Invalid image extension');
    const tags = parseTagList(body.tags);
    if (!tags) return problem(400, 'Invalid tags');
    if (tags.length > 0 && caller.kind !== 'device') return problem(400, 'Tags can only be set from the desktop app');

    const existing = await store.getItem(id);

    // Already in the vault: answer with it, adding any new tags (so retries are safe).
    if (existing && existing.status === 'active') {
      if (existing.ext !== ext) return problem(400, 'This file is already in the vault with a different extension');
      const merged = applyTagChange(itemTags(existing), { add: tags });
      const item = merged.length === itemTags(existing).length ? existing : { ...existing, tags: merged };
      await store.saveItem(item);
      return json(200, item);
    }

    // Both files must be stored before the row is written, so browse never lists a broken item.
    const missing = await store.findMissingFiles(id, ext);
    if (missing.length > 0) {
      return problem(409, 'Upload the original and thumbnail before registering the item', { missing });
    }

    // Deleted earlier: uploading it again brings it back with its old tags.
    if (existing) {
      const merged = applyTagChange(itemTags(existing), { add: tags });
      const restored = await store.markActive({ ...existing, ...(merged.length ? { tags: merged } : {}) });
      announce({ type: 'vault-changed' });
      return json(200, restored);
    }

    /** @type {store.Item} */
    const item = {
      id,
      ext: ext.toLowerCase(),
      date: typeof body.date === 'string' ? body.date : new Date().toISOString(),
      status: 'active',
      randomKey: Math.random(),
      ...(tags.length ? { tags } : {})
    };
    await store.saveItem(item);
    announce({ type: 'vault-changed' });
    return json(200, item);
  }))

  .add('GET', '/api/assets/:id/integrity', guarded(Access.UPLOADER, async ({ params }) => {
    const { id } = params;
    if (!isItemId(id)) return problem(400, 'Invalid image id');

    // A deleted item counts as absent, so apps upload it again (which restores it).
    const item = await visibleItem(id);
    if (!item) {
      return json(200, { id, metadataExists: false, originalExists: false, thumbnailExists: false, repairRequired: false, missing: [] });
    }
    const missing = await store.findMissingFiles(id, isValidExt(item.ext) ? item.ext : null);
    return json(200, {
      id,
      metadataExists: true,
      originalExists: !missing.includes('original'),
      thumbnailExists: !missing.includes('thumbnail'),
      repairRequired: missing.length > 0,
      missing,
      item
    });
  }))

  // ---- Changing items (paired PCs only) ----

  .add('PATCH', '/api/assets/:id/tags', guarded(Access.DEVICE, async ({ request, params }) => {
    const body = await readJson(request);
    const add = parseTagList(body?.add);
    const remove = parseTagList(body?.remove);
    if (!body || !add || !remove) return problem(400, 'Invalid tags');
    const item = await visibleItem(params.id);
    if (!item) return problem(404, 'Item not found');

    const tags = applyTagChange(itemTags(item), { add, remove });
    const { tags: _old, ...rest } = item;
    await store.saveItem(tags.length ? { ...rest, tags } : rest);
    announce({ type: 'vault-changed' });
    return json(200, { id: item.id, tags });
  }))

  .add('DELETE', '/api/assets/:id', guarded(Access.DEVICE, async ({ params }) => {
    if (!isItemId(params.id)) return problem(400, 'Invalid image id');
    const item = await visibleItem(params.id);
    if (!item) return json(200, { id: params.id, deleted: false });
    const { deletedAt, restorableUntil } = await store.markDeleted(item);
    announce({ type: 'vault-changed' });
    return json(200, { id: item.id, deleted: true, deletedAt, restorableUntil });
  }))

  .add('POST', '/api/assets/:id/restore', guarded(Access.DEVICE, async ({ params }) => {
    const item = await store.getItem(params.id);
    if (!item) return problem(404, 'This item is gone for good');
    if (item.status === 'active') return json(200, { id: item.id, restored: true, item });
    const restored = await store.markActive(item);
    announce({ type: 'vault-changed' });
    return json(200, { id: item.id, restored: true, item: restored });
  }))

  .add('DELETE', '/api/devices/:deviceId', guarded(Access.DEVICE, async ({ params }) => {
    const removed = await store.removeDevice(params.deviceId);
    return json(200, { deviceId: params.deviceId, removed });
  }));
