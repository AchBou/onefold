// Turns a folder of photos and short videos into the demo's sample set:
//
//   static/demo-samples/photos/<name>   the files (photos at most 1600 px on their long side)
//   static/demo-samples/thumbs/<name>.jpeg   320 px thumbnails, for items already in the vault
//   static/demo-samples/manifest.json   tags and where each sample starts (see below)
//
// Usage:  npm run samples -- <folder>
//
// File names give the tags: "sunset-sea-2.jpg" gets the tags "sunset" and "sea".
// Where each sample starts is decided by its place in the sorted list, so every run gives the
// same world:
//
//   - most photos start in the vault, some on the PC, some on the phone
//   - two vault photos are also on the PC, and one PC photo is also on the phone, so the demo
//     shows duplicates being skipped
//   - the last four photos start nowhere: they are the demo page's "Add a photo" choices
//   - the first video starts on the PC, the second on the phone
//
// Needs ffmpeg: the desktop app's copy (apps/desktop/src-tauri/binaries/ffmpeg.exe, from
// `npm run ffmpeg:ensure` there) or one on PATH. Do not use private photos: the demo is public.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const demoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(demoRoot, 'static', 'demo-samples');
const sourceDir = process.argv[2];

const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm']);
const SPARE_COUNT = 4;

function findFfmpeg() {
  const bundled = path.join(demoRoot, '..', 'desktop', 'src-tauri', 'binaries', 'ffmpeg.exe');
  return existsSync(bundled) ? bundled : 'ffmpeg';
}

/** @param {string[]} args */
function ffmpeg(args) {
  execFileSync(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
}

/** "sunset-sea-2.jpg" → ["sea", "sunset"] @param {string} fileName */
function tagsFromName(fileName) {
  const words = path.parse(fileName).name.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 1);
  return [...new Set(words)].sort();
}

/**
 * Where photo number `index` (of `count`) starts. See the comment at the top.
 * @param {number} index
 * @param {number} count
 * @returns {string[]}
 */
function startingPlaces(index, count) {
  if (index >= count - SPARE_COUNT) return [];
  const places = [['vault'], ['vault'], ['pc'], ['phone']][index % 4];
  if (index === 0 || index === 4) return ['vault', 'pc']; // already in the vault: the PC skips it
  if (index === 2) return ['pc', 'phone']; // whichever uploads first, the other finds it saved
  return places;
}

function main() {
  if (!sourceDir || !existsSync(sourceDir) || !statSync(sourceDir).isDirectory()) {
    console.error('Usage: npm run samples -- <folder with photos and short videos>');
    process.exit(1);
  }

  const names = readdirSync(sourceDir).sort();
  const photos = names.filter((name) => PHOTO_EXTENSIONS.has(path.extname(name).toLowerCase()));
  const videos = names.filter((name) => VIDEO_EXTENSIONS.has(path.extname(name).toLowerCase()));
  if (photos.length < SPARE_COUNT + 4) {
    console.error(`Give at least ${SPARE_COUNT + 4} photos.`);
    process.exit(1);
  }

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(path.join(outDir, 'photos'), { recursive: true });
  mkdirSync(path.join(outDir, 'thumbs'), { recursive: true });

  const samples = [];

  photos.forEach((name, index) => {
    const id = path.parse(name).name;
    const file = `photos/${id}.jpg`;
    const thumb = `thumbs/${id}.jpeg`;
    ffmpeg(['-i', path.join(sourceDir, name), '-vf', 'scale=w=1600:h=1600:force_original_aspect_ratio=decrease', '-q:v', '4', path.join(outDir, file)]);
    ffmpeg(['-i', path.join(outDir, file), '-vf', 'scale=w=320:h=320:force_original_aspect_ratio=decrease', '-q:v', '5', path.join(outDir, thumb)]);
    samples.push({ id, file, thumb, tags: tagsFromName(name), startsOn: startingPlaces(index, photos.length) });
    console.log(`photo ${file}  →  ${samples.at(-1).startsOn.join(', ') || 'spare'}`);
  });

  videos.forEach((name, index) => {
    const id = path.parse(name).name;
    const file = `photos/${name}`;
    const thumb = `thumbs/${id}.jpeg`;
    copyFileSync(path.join(sourceDir, name), path.join(outDir, file));
    ffmpeg(['-ss', '1', '-i', path.join(outDir, file), '-frames:v', '1', '-vf', 'scale=w=320:h=320:force_original_aspect_ratio=decrease', '-q:v', '5', path.join(outDir, thumb)]);
    samples.push({ id, file, thumb, tags: ['video'], startsOn: [index % 2 === 0 ? 'pc' : 'phone'] });
    console.log(`video ${file}  →  ${samples.at(-1).startsOn.join(', ')}`);
  });

  writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify({ samples }, null, 2)}\n`);
  console.log(`\n${samples.length} samples written to ${path.relative(process.cwd(), outDir)}`);
}

main();
