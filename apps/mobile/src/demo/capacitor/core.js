import { choosePhotos, confirmMoveToTrash } from '../androidSheets.js';
import { contentUriFor, deleteFromGallery, idFromContentUri, photoUrl } from '../pretendPhone.js';

// Stand-in for "@capacitor/core" in the demo build: the app believes it runs on Android, and
// its OnefoldMedia plugin calls land here instead of in OnefoldMediaPlugin.java.

export const Capacitor = {
  isNativePlatform: () => true,
  getPlatform: () => 'android',
  /** The picker already hands out URLs the page can load. @param {string} path */
  convertFileSrc: (path) => path
};

/** The three calls the app makes on OnefoldMedia (src/lib/mobile/media.js). */
const pretendMediaPlugin = {
  /** Opens the photo picker. Answers like the Java plugin: { items: [{ cachePath, name, … }] }. */
  async pickMedia() {
    const photos = await choosePhotos();
    return {
      items: photos.map((photo) => ({
        cachePath: photoUrl(photo.id),
        name: photo.name,
        mimeType: photo.mimeType,
        sourceUri: contentUriFor(photo.id),
        sourcePath: null
      }))
    };
  },

  /**
   * Asks "Allow Onefold to move … to trash?" and deletes on Allow.
   * @param {{ sourceUris: string[] }} options
   */
  async deletePickedMedia({ sourceUris }) {
    const allowed = await confirmMoveToTrash(sourceUris.length);
    if (allowed) await deleteFromGallery(sourceUris.map(idFromContentUri));
    return { deleted: allowed };
  },

  /**
   * A JPEG frame from a video, as a data URL.
   * @param {{ sourceDataUrl?: string, maxDimension: number }} options
   */
  async createVideoThumbnail({ sourceDataUrl, maxDimension }) {
    if (!sourceDataUrl) throw new Error('No video data');
    return { thumbnailDataUrl: await videoFrameAsJpeg(sourceDataUrl, maxDimension) };
  }
};

/**
 * @param {string} name
 * @returns {any}
 */
export function registerPlugin(name) {
  if (name === 'OnefoldMedia') return pretendMediaPlugin;
  throw new Error(`The plugin ${name} is not part of the browser demo`);
}

/**
 * @param {string} url
 * @param {number} maxDimension
 * @returns {Promise<string>}
 */
function videoFrameAsJpeg(url, maxDimension) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(video.duration * 0.25, Math.max(video.duration - 0.1, 0));
    };
    video.onseeked = () => {
      const scale = Math.min(1, maxDimension / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    video.onerror = () => reject(new Error('Could not decode the video'));
    video.src = url;
  });
}
