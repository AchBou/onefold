import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canShowAsImage,
  formatSize,
  formatUploadFailureMessage,
  getFileExt,
  getIconForFile,
  isMediaFile,
  isVideoFile,
  newestFirst,
  plural,
  toWindowsPath
} from '../src/lib/uploader/fileInfo.js';

test('reads extensions in lowercase and knows which files are media', () => {
  assert.equal(getFileExt('Holiday.JPG'), 'jpg');
  assert.equal(isMediaFile('clip.webm'), true);
  assert.equal(isMediaFile('notes.txt'), false);
  assert.equal(isMediaFile('no-extension'), false);
});

test('videos get a frame, TIFFs an icon, everything else shows as an image', () => {
  assert.equal(isVideoFile('a.mp4'), true);
  assert.equal(canShowAsImage('a.mp4'), false);
  assert.equal(canShowAsImage('scan.tiff'), false);
  assert.equal(canShowAsImage('photo.png'), true);
  assert.equal(getIconForFile('a.webm'), '🎬');
  assert.equal(getIconForFile('a.unknown'), '🖼️');
});

test('formats sizes and counts', () => {
  assert.equal(formatSize(200), '1 KB');
  assert.equal(formatSize(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(plural(1), '1 file');
  assert.equal(plural(3), '3 files');
});

test('uses one path form for Windows files', () => {
  assert.equal(toWindowsPath('C:/Photos/a.jpg'), 'C:\\Photos\\a.jpg');
});

test('explains a broken video instead of showing the raw ffmpeg error', () => {
  const broken = formatUploadFailureMessage({ name: 'a.webm' }, 'Failed to repair', new Error('EBML header parsing failed'));
  const other = formatUploadFailureMessage({ name: 'a.jpg' }, 'Failed to repair', new Error('Network down'));

  assert.match(broken, /corrupted or not a valid video/);
  assert.equal(other, 'Failed to repair a.jpg: Network down');
});

test('sorts newest first, then by name', () => {
  const files = [
    { name: 'b.jpg', modifiedAt: 1 },
    { name: 'a.jpg', modifiedAt: 1 },
    { name: 'c.jpg', modifiedAt: 5 }
  ];
  assert.deepEqual(files.sort(newestFirst).map((file) => file.name), ['c.jpg', 'a.jpg', 'b.jpg']);
});

test('the worker pool runs every item, never more at once than its size, and can stop early', async () => {
  const { poolSizeFor, runInPool } = await import('../src/lib/uploader/workerPool.js');
  let running = 0;
  let peak = 0;
  const done = [];

  await runInPool([1, 2, 3, 4, 5], 2, async (item) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    done.push(item);
    running -= 1;
  });

  assert.deepEqual(done.sort(), [1, 2, 3, 4, 5]);
  assert.equal(peak, 2);

  const started = [];
  await runInPool([1, 2, 3], 1, async (item) => { started.push(item); }, () => started.length >= 1);
  assert.deepEqual(started, [1]);

  assert.equal(poolSizeFor(16), 6);
  assert.equal(poolSizeFor(2), 2);
});
