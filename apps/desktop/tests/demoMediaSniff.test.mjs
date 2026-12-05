import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sniffMedia } from '../src/demo/mediaInBrowser.js';

// The browser demo's copy of the Rust command inspect_media_header must give the same answers
// as sniff_media in src-tauri/src/lib.rs (its tests use the same cases).

const bytes = (/** @type {string} */ text) => new TextEncoder().encode(text);

test('real media is recognised by its first bytes', () => {
  assert.deepEqual(sniffMedia(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), { kind: 'jpeg', looks_like: null });
  assert.deepEqual(sniffMedia(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01])), { kind: 'webm', looks_like: null });
  assert.deepEqual(sniffMedia(bytes('\0\0\0\x18ftypmp42')), { kind: 'mp4', looks_like: null });
  assert.deepEqual(sniffMedia(bytes('RIFF\0\0\0\0WEBPVP8 ')), { kind: 'webp', looks_like: null });
});

test('look-alikes are described instead', () => {
  assert.equal(sniffMedia(bytes('<!DOCTYPE html><html>')).looks_like, 'a web page');
  assert.equal(sniffMedia(bytes('﻿  <html lang=en>')).looks_like, 'a web page');
  assert.equal(sniffMedia(bytes('{"error":"expired"}')).looks_like, 'a text file');
  assert.equal(sniffMedia(new Uint8Array()).looks_like, 'an empty file');
  assert.equal(sniffMedia(new Uint8Array([0, 1, 2, 3, 4])).looks_like, 'unknown data');
});
