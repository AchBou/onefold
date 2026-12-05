import { listGallery, photoUrl } from './pretendPhone.js';

// Look-alikes of the two Android screens the phone app opens: the photo picker, and the
// "Allow Onefold to move these items to trash?" question. They are drawn in Android's own
// plain style (not Onefold's), because on a real phone they are not part of the app.
//
// Plain DOM, no Svelte: they replace system screens, so they sit on top of everything.

const STYLE_ID = 'demo-android-sheets';

const CSS = `
.android-scrim { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: flex-end;
  background: rgba(0,0,0,.45); font-family: Roboto, system-ui, sans-serif; }
.android-sheet { width: 100%; max-height: 88vh; display: flex; flex-direction: column;
  border-radius: 28px 28px 0 0; background: #f7f2fa; color: #1d1b20; }
.android-sheet header { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px 10px; }
.android-sheet h2 { margin: 0; font-size: 20px; font-weight: 500; }
.android-sheet .count { font-size: 14px; color: #49454f; }
.android-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; padding: 0 3px; overflow-y: auto; }
.android-grid button { position: relative; aspect-ratio: 1; padding: 0; border: 0; background: #e6e0e9; cursor: pointer; overflow: hidden; }
.android-grid img, .android-grid video { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .15s; }
.android-grid button[aria-pressed="true"] img, .android-grid button[aria-pressed="true"] video { transform: scale(.86); border-radius: 14px; }
.android-grid .tick { position: absolute; top: 6px; left: 6px; width: 22px; height: 22px; border-radius: 50%;
  border: 2px solid #fff; background: rgba(0,0,0,.25); }
.android-grid button[aria-pressed="true"] .tick { background: #6750a4; box-shadow: inset 0 0 0 3px #fff; }
.android-grid .badge { position: absolute; right: 6px; bottom: 6px; padding: 1px 6px; border-radius: 8px;
  background: rgba(0,0,0,.6); color: #fff; font-size: 11px; }
.android-empty { padding: 32px 20px; text-align: center; color: #49454f; }
.android-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 14px 20px 22px; }
.android-actions button { min-height: 40px; padding: 0 22px; border: 0; border-radius: 20px;
  background: transparent; color: #6750a4; font: 500 14px Roboto, system-ui, sans-serif; cursor: pointer; }
.android-actions button.filled { background: #6750a4; color: #fff; }
.android-actions button:disabled { opacity: .4; cursor: default; }
.android-dialog { margin: auto; width: min(320px, 86vw); padding: 24px; border-radius: 28px; background: #ece6f0; color: #1d1b20; }
.android-dialog h2 { margin: 0 0 14px; font-size: 22px; font-weight: 400; }
.android-dialog p { margin: 0; font-size: 14px; line-height: 1.45; color: #49454f; }
.android-dialog .android-actions { padding: 22px 0 0; }
.android-scrim.centered { align-items: center; }
`;

function addStyleOnce() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

/**
 * Builds an element from HTML written in this file (never from visitor input).
 * @param {string} html
 */
function element(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return /** @type {HTMLElement} */ (template.content.firstElementChild);
}

/** @param {string} text */
function escapeText(text) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * The photo picker. Resolves with the chosen photos, or [] when closed with Cancel.
 * @returns {Promise<import('./pretendPhone.js').GalleryPhoto[]>}
 */
export async function choosePhotos() {
  addStyleOnce();
  const photos = await listGallery();
  /** @type {Set<string>} */
  const chosen = new Set();

  const scrim = element(`
    <div class="android-scrim" role="dialog" aria-label="Select items">
      <div class="android-sheet">
        <header><h2>Select items</h2><span class="count">Tap to select</span></header>
        <div class="android-grid"></div>
        <div class="android-actions">
          <button type="button" data-action="cancel">Cancel</button>
          <button type="button" class="filled" data-action="add" disabled>Add</button>
        </div>
      </div>
    </div>`);
  const grid = /** @type {HTMLElement} */ (scrim.querySelector('.android-grid'));
  const count = /** @type {HTMLElement} */ (scrim.querySelector('.count'));
  const addButton = /** @type {HTMLButtonElement} */ (scrim.querySelector('[data-action="add"]'));

  if (photos.length === 0) {
    grid.replaceWith(element('<p class="android-empty">No photos on this phone. Use “Take a photo” beside the phone.</p>'));
  }
  for (const photo of photos) {
    const isVideo = photo.mimeType.startsWith('video/');
    const media = isVideo
      ? `<video src="${photoUrl(photo.id)}#t=0.5" muted preload="metadata"></video><span class="badge">Video</span>`
      : `<img src="${photoUrl(photo.id)}" alt="" loading="lazy" />`;
    const tile = element(`<button type="button" aria-pressed="false" title="${escapeText(photo.name)}">${media}<span class="tick"></span></button>`);
    tile.addEventListener('click', () => {
      if (chosen.has(photo.id)) chosen.delete(photo.id);
      else chosen.add(photo.id);
      tile.setAttribute('aria-pressed', String(chosen.has(photo.id)));
      count.textContent = chosen.size ? `${chosen.size} selected` : 'Tap to select';
      addButton.disabled = chosen.size === 0;
    });
    grid.append(tile);
  }

  document.body.append(scrim);
  return new Promise((resolve) => {
    scrim.addEventListener('click', (event) => {
      const action = /** @type {HTMLElement} */ (event.target).closest('[data-action]')?.getAttribute('data-action');
      if (!action) return;
      scrim.remove();
      resolve(action === 'add' ? photos.filter((photo) => chosen.has(photo.id)) : []);
    });
  });
}

/**
 * Android's own question before an app deletes media. Resolves true for Allow.
 * @param {number} count
 */
export function confirmMoveToTrash(count) {
  addStyleOnce();
  const items = count === 1 ? 'this item' : `these ${count} items`;
  const scrim = element(`
    <div class="android-scrim centered" role="alertdialog" aria-label="Move to trash">
      <div class="android-dialog">
        <h2>Allow Onefold to move ${items} to trash?</h2>
        <p>Items in trash are deleted after 30 days.</p>
        <div class="android-actions">
          <button type="button" data-action="deny">Deny</button>
          <button type="button" class="filled" data-action="allow">Allow</button>
        </div>
      </div>
    </div>`);

  document.body.append(scrim);
  return new Promise((resolve) => {
    scrim.addEventListener('click', (event) => {
      const action = /** @type {HTMLElement} */ (event.target).closest('[data-action]')?.getAttribute('data-action');
      if (!action) return;
      scrim.remove();
      resolve(action === 'allow');
    });
  });
}
