import { buildApiUrl } from "./vaultAddress.svelte.js";
import { vaultRequest } from "./vaultApi.js";

/**
 * What the vault holds for one file (GET /api/assets/{id}/integrity).
 * uploader/uploadSafety.js turns this answer into "safe to remove from this PC" or not.
 *
 * @typedef {{
 *   id: string,
 *   metadataExists: boolean,
 *   originalExists: boolean,
 *   thumbnailExists: boolean,
 *   repairRequired: boolean,
 *   missing: string[],
 *   item?: { id: string, ext: string, tags?: string[] }
 * }} AssetIntegrity
 */

/**
 * Asks the vault what it holds for a file hash. Returns null when the check fails, so
 * callers treat the file as "unknown" and never as safely stored.
 * @param {string} hex
 * @returns {Promise<AssetIntegrity | null>}
 */
export async function checkAssetIntegrityByHex(hex) {
  if (!hex) return null;

  try {
    return await vaultRequest(buildApiUrl(`/assets/${hex}/integrity`));
  } catch (error) {
    console.warn("Integrity check failed", error);
    return null;
  }
}
