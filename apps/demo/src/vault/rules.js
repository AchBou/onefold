// The vault's rules that do not touch storage, written to match the real backend
// (backend/src/items/tags.mjs, random-browse.mjs, storage.mjs, media-rules.mjs).
// Pure functions only, so tests/rules.test.mjs can check them under Node.

import { OWNER_ID } from './config.js';

// --- File types --------------------------------------------------------------------------

/** @type {Record<string, string>} */
export const MIME_BY_EXT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webm: 'video/webm',
  mp4: 'video/mp4'
};

/** @param {unknown} ext */
export function isValidExt(ext) {
  return typeof ext === 'string' && Object.hasOwn(MIME_BY_EXT, ext.toLowerCase());
}

// --- Where files live --------------------------------------------------------------------

/** @param {string} id @param {string} ext */
export function originalKey(id, ext) {
  return `u/${OWNER_ID}/files/${id}.${ext.toLowerCase()}`;
}

/** @param {string} id */
export function thumbnailKey(id) {
  return `u/${OWNER_ID}/thumbnails/thumbnail-${id}.jpeg`;
}

// --- Tags --------------------------------------------------------------------------------

const MAX_TAG_LENGTH = 32;
const TAG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u;

/** The stored form of a tag ("  Beach " → "beach"), or null when it is not allowed. @param {unknown} value */
export function normalizeTag(value) {
  if (typeof value !== 'string') return null;
  const tag = value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  return tag && tag.length <= MAX_TAG_LENGTH && TAG_PATTERN.test(tag) ? tag : null;
}

/** A clean, sorted tag list, or null when the value is not a list of allowed tags. @param {unknown} value */
export function parseTagList(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) return null;
  const tags = value.map(normalizeTag);
  return tags.includes(null) ? null : [...new Set(/** @type {string[]} */ (tags))].sort();
}

/** @param {{ tags?: string[] }} item */
export function itemTags(item) {
  return Array.isArray(item?.tags) ? item.tags : [];
}

/**
 * Adds and removes tags, keeping the list sorted and without duplicates.
 * @param {string[]} current
 * @param {{ add?: string[], remove?: string[] }} change
 */
export function applyTagChange(current, { add = [], remove = [] }) {
  const result = new Set(current);
  for (const tag of remove) result.delete(tag);
  for (const tag of add) result.add(tag);
  return [...result].sort();
}

/**
 * Reads "?tags=a,b" or "?untagged=1". Returns null when the filter is not valid.
 * @param {URLSearchParams} query
 * @returns {{ tags: string[], untagged: boolean } | null}
 */
export function parseTagFilter(query) {
  const untagged = query.get('untagged') === '1' || query.get('untagged') === 'true';
  const raw = (query.get('tags') || '').trim();
  const tags = parseTagList(raw ? raw.split(',') : []);
  if (!tags || (untagged && tags.length > 0)) return null;
  return { tags, untagged };
}

/** @param {{ tags?: string[] }} item @param {{ tags: string[], untagged: boolean }} filter */
export function matchesTagFilter(item, filter) {
  const tags = itemTags(item);
  return filter.untagged ? tags.length === 0 : filter.tags.every((tag) => tags.includes(tag));
}

/** Every tag in use with its count, most used first. @param {{ tags?: string[] }[]} items */
export function countTags(items) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const item of items) {
    for (const tag of itemTags(item)) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

// --- The shuffled browse feed ------------------------------------------------------------
//
// Each first page picks a random seed. An item's place in the feed is a hash of seed + id,
// so the order stays the same while someone scrolls, and the cursor only has to remember the
// seed and the last place shown.

const DEFAULT_LIMIT = 24;
const MAX_LIMIT = 48;

/** The page size from "?limit=", or null when it is not 1..48. @param {string | null} raw */
export function parseLimit(raw) {
  if (raw == null || raw === '') return DEFAULT_LIMIT;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= MAX_LIMIT ? value : null;
}

/**
 * An item's place in one shuffle: a quick, stable hash (FNV-1a) of seed + id, then the id's
 * start so two items never share a place. Compared as strings.
 * @param {string} seed
 * @param {string} id
 */
export function shufflePosition(seed, id) {
  let hash = 0x811c9dc5;
  for (const char of `${seed}:${id}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0') + id.slice(0, 8);
}

/** @param {{ seed: string, after: string }} state */
export function encodeCursor(state) {
  return btoa(JSON.stringify(state));
}

/** The cursor's state, a fresh start for no cursor, or null when it is damaged. @param {string | null} cursor */
export function decodeCursor(cursor) {
  if (!cursor) return { seed: null, after: '' };
  try {
    const state = JSON.parse(atob(cursor));
    return typeof state?.seed === 'string' && typeof state?.after === 'string' ? state : null;
  } catch {
    return null;
  }
}

/**
 * One page of the shuffled feed.
 * @template {{ id: string }} T
 * @param {T[]} items       the items that match the filter
 * @param {{ seed: string | null, after: string }} state  from decodeCursor
 * @param {number} limit
 * @param {() => string} newSeed
 */
export function pageOfShuffle(items, state, limit, newSeed) {
  const seed = state.seed || newSeed();
  const ordered = items
    .map((item) => ({ item, position: shufflePosition(seed, item.id) }))
    .filter(({ position }) => position > state.after)
    .sort((a, b) => (a.position < b.position ? -1 : 1));

  const page = ordered.slice(0, limit);
  const hasMore = ordered.length > limit;
  return {
    items: page.map(({ item }) => item),
    seed,
    cursor: hasMore ? encodeCursor({ seed, after: page[page.length - 1].position }) : null,
    hasMore
  };
}
