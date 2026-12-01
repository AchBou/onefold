// Facts about local files in the watched folder, with no Svelte or Tauri code, so they can
// be unit tested (tests/fileInfo.test.mjs).

/**
 * A file in the watched folder, as the uploader lists it.
 * @typedef {{
 *   name: string,
 *   path: string,
 *   isDirectory: boolean,
 *   modifiedAt: number,
 *   size: number | null
 * }} FileEntry
 */

/**
 * Where a file stands, which decides the list tab it shows under:
 * - checking: being hashed and looked up in the vault
 * - new:      not in the vault yet
 * - uploaded: in the vault, complete
 * - repair:   in the vault, but the original or thumbnail is missing
 * - failed:   the check or upload failed, or the file is not real media
 * @typedef {'checking' | 'new' | 'uploaded' | 'repair' | 'failed'} FileCategory
 * @typedef {'new' | 'uploaded' | 'repair' | 'failed' | 'all'} ListTab
 */

/**
 * Everything a file row needs to know about one file's state.
 * @typedef {{
 *   category: FileCategory,
 *   uploadStatus: string | undefined,   // 'uploading', 'repairing', 'thumbnailing', 'purging', 'removing', 'completed', 'failed'
 *   isChecked: boolean,                 // hashed and looked up in the vault
 *   checkFailed: boolean,
 *   inVault: boolean,
 *   needsRepair: boolean,              // in the vault, but a part is missing
 *   missingParts: string[],             // 'original', 'thumbnail'
 *   problem: string | undefined,        // why the file is not real media
 *   savedTags: string[],                // tags in the vault (files already uploaded)
 *   pendingTags: string[],              // tags typed for the next upload (new files)
 *   isCurrent: boolean,                 // being uploaded right now
 *   isFocused: boolean,                 // its tag box has focus
 *   isCopied: boolean                   // its name was just copied
 * }} FileRowState
 */

/**
 * What a file row can ask the uploader to do.
 * @typedef {{
 *   open: (file: FileEntry) => void,
 *   copyName: (file: FileEntry) => void,
 *   upload: (file: FileEntry) => void,
 *   repair: (file: FileEntry) => void,
 *   newCover: (file: FileEntry) => void,
 *   deleteFromVault: (file: FileEntry) => void,
 *   removeFromPc: (file: FileEntry) => void,
 *   recycleNotMedia: (file: FileEntry) => void,
 *   addPendingTags: (file: FileEntry, tags: string[]) => void,
 *   removePendingTag: (file: FileEntry, tag: string) => void,
 *   changeSavedTags: (file: FileEntry, change: { add?: string[], remove?: string[] }) => void,
 *   setFocused: (path: string | null) => void
 * }} FileRowActions
 */

/** The list tabs, in order, with the text shown when a tab is empty. */
export const LIST_TABS = /** @type {const} */ ([
  { id: 'new', label: 'New', empty: 'No new files to upload.' },
  { id: 'uploaded', label: 'Uploaded', empty: 'Nothing from this folder is uploaded yet.' },
  { id: 'repair', label: 'Needs repair', empty: 'No uploaded files are missing parts.' },
  { id: 'failed', label: 'Failed', empty: 'No failed checks or uploads.' },
  { id: 'all', label: 'All', empty: 'No media files in this folder.' }
]);

/** The photo and video types the vault accepts. Other files in the folder are ignored. */
export const MEDIA_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tiff', 'tif', 'webm', 'mp4'];

/** A simple icon per type, shown when there is no preview. */
const ICON_BY_EXTENSION = /** @type {Record<string, string>} */ ({
  jpg: '📷',
  jpeg: '📷',
  png: '🖼️',
  gif: '🎞️',
  webp: '🧩',
  bmp: '🧱',
  tiff: '📐',
  tif: '📐',
  webm: '🎬',
  mp4: '🎬'
});

/**
 * The extension in lowercase, without the dot ("Photo.JPG" -> "jpg").
 * @param {string} name
 */
export function getFileExt(name) {
  return name.split('.').pop()?.toLowerCase() || '';
}

/** @param {string} name */
export function isMediaFile(name) {
  return MEDIA_EXTENSIONS.includes(getFileExt(name));
}

/** @param {string} name */
export function isVideoFile(name) {
  const ext = getFileExt(name);
  return ext === 'webm' || ext === 'mp4';
}

/**
 * Whether the app window can show the file itself as an image. Videos get a frame from
 * ffmpeg instead, and TIFF does not display in the webview.
 * @param {string} name
 */
export function canShowAsImage(name) {
  const ext = getFileExt(name);
  return !isVideoFile(name) && ext !== 'tif' && ext !== 'tiff';
}

/** @param {string} name */
export function getIconForFile(name) {
  return ICON_BY_EXTENSION[getFileExt(name)] || '🖼️';
}

/**
 * Windows paths with backslashes, so the same file always has the same key.
 * @param {string} path
 */
export function toWindowsPath(path) {
  return path.replace(/\//g, '\\');
}

/**
 * "3 Dec 2026, 10:42 · 2.4 MB" for a file row.
 * @param {Pick<FileEntry, 'modifiedAt' | 'size'>} file
 */
export function formatFileDetails(file) {
  const parts = [];
  if (file.modifiedAt) {
    parts.push(new Date(file.modifiedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }));
  }
  if (typeof file.size === 'number') {
    parts.push(formatSize(file.size));
  }
  return parts.join(' · ');
}

/**
 * Sizes in KB below a megabyte, in MB with one decimal above.
 * @param {number} bytes
 */
export function formatSize(bytes) {
  const megabyte = 1024 * 1024;
  return bytes >= megabyte
    ? `${(bytes / megabyte).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * "1 file" / "3 files".
 * @param {number} count
 * @param {string} [noun]
 */
export function plural(count, noun = 'file') {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * The message of an error, for showing to the person.
 * @param {unknown} error
 */
export function getErrorDetail(error) {
  return error instanceof Error ? error.message : 'Unknown error';
}

// What ffmpeg says when a video file is damaged or not really a video.
const BROKEN_VIDEO_SIGNS = [
  'invalid data found when processing input',
  'ebml header parsing failed',
  'error opening input file',
  'moov atom not found'
];

/**
 * A failure message for a file. For a broken video it explains that no thumbnail can be made
 * until the file is replaced, instead of showing ffmpeg's raw error.
 * @param {Pick<FileEntry, 'name'>} file
 * @param {string} prefix  e.g. "Failed to repair"
 * @param {unknown} error
 */
export function formatUploadFailureMessage(file, prefix, error) {
  const detail = getErrorDetail(error);
  const lower = detail.toLowerCase();

  if (isVideoFile(file.name) && BROKEN_VIDEO_SIGNS.some((sign) => lower.includes(sign))) {
    return `${prefix} ${file.name}: the source video is corrupted or not a valid video file, so the thumbnail cannot be regenerated until the file is replaced.`;
  }

  return `${prefix} ${file.name}: ${detail}`;
}

/**
 * Newest first, then by name, so files just added to the folder are at the top.
 * @param {FileEntry} a
 * @param {FileEntry} b
 */
export function newestFirst(a, b) {
  return b.modifiedAt - a.modifiedAt || a.name.localeCompare(b.name);
}
