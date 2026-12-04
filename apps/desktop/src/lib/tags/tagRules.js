// The rules for a tag, the same as the backend's (backend/src/items/tags.mjs): lowercase,
// single spaces, letters in any language, digits, spaces, "-" and "_", at most 32 characters.
// Plain functions with no network code; the vault calls for tags live in vault/tags.js.

const TAG_RE = /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u;
export const MAX_TAG_LENGTH = 32;

/**
 * @param {string} value
 * @returns {string | null} the stored form of the tag, or null when it is not allowed
 */
export function normalizeTag(value) {
  const tag = String(value ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  return tag && tag.length <= MAX_TAG_LENGTH && TAG_RE.test(tag) ? tag : null;
}

/**
 * Splits typed text on commas into tags, skipping ones that are not allowed.
 * @param {string} text
 * @returns {{ tags: string[], rejected: string[] }}
 */
export function parseTagInput(text) {
  /** @type {string[]} */
  const tags = [];
  /** @type {string[]} */
  const rejected = [];
  for (const part of String(text ?? "").split(",")) {
    if (!part.trim()) continue;
    const tag = normalizeTag(part);
    if (!tag) rejected.push(part.trim());
    else if (!tags.includes(tag)) tags.push(tag);
  }
  return { tags, rejected };
}
