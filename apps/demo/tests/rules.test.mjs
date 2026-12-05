import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyTagChange, countTags, decodeCursor, encodeCursor, matchesTagFilter, normalizeTag,
  originalKey, pageOfShuffle, parseLimit, parseTagFilter, parseTagList, thumbnailKey
} from '../src/vault/rules.js';

// The pretend vault must follow the same rules as the real one (backend/src/items), or the
// demo would show behaviour the real apps never see.

const id = (n) => String(n).padStart(64, '0');

test('file keys follow the real storage layout', () => {
  assert.equal(originalKey(id(1), 'JPG'), `u/demo/files/${id(1)}.jpg`);
  assert.equal(thumbnailKey(id(1)), `u/demo/thumbnails/thumbnail-${id(1)}.jpeg`);
});

test('tags are trimmed, lowercased and checked like the backend does', () => {
  assert.equal(normalizeTag('  Beach  Day '), 'beach day');
  assert.equal(normalizeTag('-start'), null);
  assert.equal(normalizeTag('x'.repeat(33)), null);
  assert.deepEqual(parseTagList(['Sun', 'sun', 'beach']), ['beach', 'sun']);
  assert.equal(parseTagList('beach'), null);
  assert.deepEqual(applyTagChange(['a', 'b'], { add: ['c'], remove: ['a'] }), ['b', 'c']);
});

test('tag filters: all listed tags, or untagged, never both', () => {
  const tagged = { tags: ['beach', 'sun'] };
  const plain = {};
  const both = parseTagFilter(new URLSearchParams('tags=beach,sun'));
  assert.ok(both && matchesTagFilter(tagged, both) && !matchesTagFilter(plain, both));
  const untagged = parseTagFilter(new URLSearchParams('untagged=1'));
  assert.ok(untagged && matchesTagFilter(plain, untagged) && !matchesTagFilter(tagged, untagged));
  assert.equal(parseTagFilter(new URLSearchParams('tags=beach&untagged=1')), null);
});

test('tag counts: most used first, then by name', () => {
  assert.deepEqual(countTags([{ tags: ['b', 'a'] }, { tags: ['b'] }, {}]), [
    { tag: 'b', count: 2 },
    { tag: 'a', count: 1 }
  ]);
});

test('page size is 1..48, 24 by default', () => {
  assert.equal(parseLimit(null), 24);
  assert.equal(parseLimit('48'), 48);
  assert.equal(parseLimit('49'), null);
  assert.equal(parseLimit('two'), null);
});

test('the shuffled feed pages through every item once, in a stable order', () => {
  const items = Array.from({ length: 10 }, (_, n) => ({ id: id(n) }));
  const seen = [];
  let state = decodeCursor(null);
  let pages = 0;
  while (state) {
    const page = pageOfShuffle(items, state, 4, () => 'seed-1');
    seen.push(...page.items.map((item) => item.id));
    state = page.cursor ? decodeCursor(page.cursor) : null;
    pages += 1;
  }
  assert.equal(pages, 3);
  assert.deepEqual([...seen].sort(), items.map((item) => item.id).sort());

  const again = pageOfShuffle(items, { seed: 'seed-1', after: '' }, 10, () => 'unused');
  assert.deepEqual(again.items.map((item) => item.id), seen);
});

test('a damaged cursor is refused', () => {
  assert.equal(decodeCursor('not base64 json'), null);
  assert.deepEqual(decodeCursor(encodeCursor({ seed: 's', after: 'a' })), { seed: 's', after: 'a' });
});
