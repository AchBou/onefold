import { forgetVideoPreview, requestVideoPreview } from '../functions/videoPreview.js';
import { getErrorDetail } from './fileInfo.js';

// Preview pictures for the file list.
//
// - Photos show the local file itself. If the window cannot display one, it is remembered
//   in `failedImages` and the row falls back to an icon.
// - Videos show a frame made by ffmpeg (videoPreview.js). Frames are only made once a row
//   scrolls into view (`lazyVideoFrame`), because making them for a whole folder is slow.
//
// The state is shared by every row and the "now uploading" card, so a frame is made once.

export const previews = $state({
  /** @type {Record<string, true>} photos the window could not display, by path */
  failedImages: {},
  /** @type {Record<string, string>} video frame URLs, by path */
  videoFrames: {},
  /** @type {Record<string, string>} why a video frame could not be made, by path */
  videoFailures: {}
});

/**
 * Svelte action: asks for a video frame the first time the element comes near the screen.
 * Usage: <span use:lazyVideoFrame={file}>
 * @param {HTMLElement} node
 * @param {{ path: string, modifiedAt?: number }} file
 */
export function lazyVideoFrame(node, file) {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();

    requestVideoPreview(file.path, file.modifiedAt || 0)
      .then((url) => {
        previews.videoFrames[file.path] = url;
      })
      .catch((error) => {
        console.warn('No preview frame for', file.path, error);
        previews.videoFailures[file.path] = `No preview: ${getErrorDetail(error)}`;
      });
  }, { rootMargin: '300px' });

  observer.observe(node);
  return { destroy: () => observer.disconnect() };
}

/**
 * Lets a video try for a frame again (after "New cover" fixed the file, for example).
 * @param {string} path
 */
export function retryVideoFrame(path) {
  if (previews.videoFrames[path]) return;
  forgetVideoPreview(path);
  delete previews.videoFailures[path];
}
