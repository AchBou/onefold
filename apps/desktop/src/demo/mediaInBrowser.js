// Browser versions of two Rust commands: reading what a file's first bytes say it is, and
// making a JPEG thumbnail. Used only by the demo build (see tauri/core.js).

/**
 * Mirrors sniff_media in src-tauri/src/lib.rs: the media type the bytes match, or a short
 * description of what they look like instead.
 * @param {Uint8Array} bytes  the file's first bytes (32 are enough)
 * @returns {{ kind: string | null, looks_like: string | null }}
 */
export function sniffMedia(bytes) {
  const startsWith = (/** @type {number[]} */ sig, offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  const ascii = (/** @type {string} */ text) => [...text].map((c) => c.charCodeAt(0));

  /** @type {string | null} */
  let kind = null;
  if (startsWith([0xff, 0xd8, 0xff])) kind = 'jpeg';
  else if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) kind = 'png';
  else if (startsWith(ascii('GIF87a')) || startsWith(ascii('GIF89a'))) kind = 'gif';
  else if (bytes.length >= 12 && startsWith(ascii('RIFF')) && startsWith(ascii('WEBP'), 8)) kind = 'webp';
  else if (startsWith(ascii('BM'))) kind = 'bmp';
  else if (startsWith([0x49, 0x49, 0x2a, 0x00]) || startsWith([0x4d, 0x4d, 0x00, 0x2a])) kind = 'tiff';
  else if (startsWith([0x1a, 0x45, 0xdf, 0xa3])) kind = 'webm';
  else if (bytes.length >= 8 && startsWith(ascii('ftyp'), 4)) kind = 'mp4';
  if (kind) return { kind, looks_like: null };

  const start = new TextDecoder().decode(bytes).replace(/^﻿/, '').trimStart().toLowerCase();
  let looksLike = 'unknown data';
  if (bytes.length === 0) looksLike = 'an empty file';
  else if (start.startsWith('<!doctype') || start.startsWith('<html')) looksLike = 'a web page';
  else if (start.startsWith('{') || start.startsWith('<')) looksLike = 'a text file';
  return { kind: null, looks_like: looksLike };
}

/**
 * A JPEG thumbnail of a photo or video, at most `maxDimension` pixels on its longest side.
 * Returns the bytes as a plain number array, like the Rust commands do.
 * @param {string} url  where the browser can load the file
 * @param {boolean} isVideo
 * @param {number} maxDimension
 * @returns {Promise<number[]>}
 */
export async function makeThumbnail(url, isVideo, maxDimension) {
  const { source, width, height } = isVideo ? await loadVideoFrame(url) : await loadImage(url);

  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Could not encode the thumbnail'))), 'image/jpeg', 0.85);
  });
  return Array.from(new Uint8Array(await /** @type {Blob} */ (blob).arrayBuffer()));
}

/** @param {string} url */
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ source: image, width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error('Could not decode the image'));
    image.src = url;
  });
}

/** A frame a quarter of the way into a video. @param {string} url */
function loadVideoFrame(url) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(video.duration * 0.25, Math.max(video.duration - 0.1, 0));
    };
    video.onseeked = () => resolve({ source: video, width: video.videoWidth, height: video.videoHeight });
    video.onerror = () => reject(new Error('Could not decode the video'));
    video.src = url;
  });
}
