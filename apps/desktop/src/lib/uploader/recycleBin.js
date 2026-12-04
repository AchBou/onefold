import { invoke } from "@tauri-apps/api/core";
import { checkAssetIntegrityByHex } from "../vault/integrity.js";
import { confirmStoredFiles } from "./uploadSafety.js";

// Moving files off this PC. Both go through the Rust command `move_uploaded_to_recycle_bin`,
// which re-hashes each file and only moves it if it still matches its hash and sits directly
// in the synced folder.

/**
 * Moves uploaded files to the Recycle Bin, but only those the vault confirms right now.
 * @param {string} folder the synced folder
 * @param {{ path: string, name: string, hash: string }[]} files
 * @returns {Promise<{ moved: string[], errors: string[] }>}
 */
export async function moveUploadedToRecycleBin(folder, files) {
  const { confirmed, errors } = await confirmStoredFiles(files, checkAssetIntegrityByHex);
  if (confirmed.length === 0) {
    return { moved: [], errors };
  }

  /** @type {{ moved: string[], errors: string[] }} */
  const result = await invoke("move_uploaded_to_recycle_bin", {
    folder,
    files: confirmed.map((file) => ({ path: file.path, hash: file.hash }))
  });
  return { moved: result.moved, errors: [...errors, ...result.errors] };
}

/**
 * Moves files that are not real media (so never uploaded) to the Recycle Bin.
 * @param {string} folder
 * @param {{ path: string, hash: string }[]} files
 * @returns {Promise<{ moved: string[], errors: string[] }>}
 */
export function moveNotMediaToRecycleBin(folder, files) {
  return invoke("move_uploaded_to_recycle_bin", { folder, files });
}
