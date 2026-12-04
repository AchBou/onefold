import { invoke } from "@tauri-apps/api/core";

/**
 * What a file's first bytes say it is (the Rust command `inspect_media_header`), so a web
 * page saved as ".webm" is caught before it is uploaded. Returns null when the file cannot
 * be read; uploadSafety.js decides what the answer means.
 * @param {string} path
 * @returns {Promise<{ kind: string | null, looks_like: string | null } | null>}
 */
export async function inspectMediaHeader(path) {
  try {
    return await invoke("inspect_media_header", { path });
  } catch (error) {
    console.warn("Could not read the start of", path, error);
    return null;
  }
}
