// The demo page: starts the pretend vault (the service worker in /sw.js), opens the three
// apps in their frames, and keeps the panels beside them up to date.
//
// Plain browser JavaScript, no framework: the page only shows state and forwards clicks.
// All the real work happens in the apps and in the service worker.

// ── Links shown on the page. Leave one empty to hide it. ─────────────────────────────────
const SITE_LINKS = {
	/** The source code, e.g. "https://github.com/<you>/onefold". */
	source: 'https://github.com/AchBou/onefold',
	/** The walkthrough video: an .mp4/.webm file, or a YouTube "embed" URL. */
	video: '',
	/**
	 * Where the Windows installer and the APK are. The page lists every release: ".../releases/latest"
	 * skips pre-releases, and the current builds are marked as one.
	 */
	releases: 'https://github.com/AchBou/onefold/releases'
};

// ── Must match apps/demo/src/vault/config.js ─────────────────────────────────────────────
const CHANNEL_NAME = 'onefold-demo';
const SEEDED_DEVICE = {
	deviceId: 'demo-pc',
	name: 'Living room PC',
	token: 'demo-device-token-living-room-pc'
};

// The apps' own settings, which the demo fills in so visitors skip their first-run setup.
const STARTED_KEY = 'onefold-demo-started-v1';
const VAULT_ADDRESS_KEY = 'onefold-vault-address-v1'; // desktop and phone (vaultAddress.svelte.js)
const DEVICE_SESSION_KEY = 'onefold-device-session-v1'; // desktop (deviceSession.svelte.js)

// ─────────────────────────────────────────────────────────────────────────────────────────

/** @param {string} selector */
const $ = (selector) => /** @type {HTMLElement} */ (document.querySelector(selector));

/** "1.4 MB" @param {number} bytes */
function formatBytes(bytes) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** "1 file" / "3 files" @param {number} count @param {string} word */
function plural(count, word) {
	return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// ── Starting the pretend vault ───────────────────────────────────────────────────────────

/** Registers the service worker and waits until it answers this page's requests. */
async function startPretendVault() {
	await navigator.serviceWorker.register('/sw.js', { scope: '/' });
	await navigator.serviceWorker.ready;
	if (navigator.serviceWorker.controller) return;

	// A hard reload (Ctrl+Shift+R) skips the service worker for this page. Wait a moment for it
	// to take over; if it does not, reload once normally.
	const tookOver = await new Promise((resolve) => {
		navigator.serviceWorker.addEventListener('controllerchange', () => resolve(true), { once: true });
		setTimeout(() => resolve(false), 1500);
	});
	if (!tookOver && !sessionStorage.getItem('onefold-demo-reloaded')) {
		sessionStorage.setItem('onefold-demo-reloaded', '1');
		location.reload();
		await new Promise(() => {}); // the page is going away
	}
}

/** Fills in the apps' first-run settings once, so the desktop app starts paired. */
function prepareAppSettings() {
	if (localStorage.getItem(STARTED_KEY)) return;
	localStorage.setItem(VAULT_ADDRESS_KEY, location.origin);
	localStorage.setItem(
		DEVICE_SESSION_KEY,
		JSON.stringify({
			token: SEEDED_DEVICE.token,
			device: { deviceId: SEEDED_DEVICE.deviceId, name: SEEDED_DEVICE.name }
		})
	);
	localStorage.setItem(STARTED_KEY, new Date().toISOString());
}

/** Loads each app into its frame (they wait until the vault is ready). */
function openApps() {
	for (const frame of document.querySelectorAll('iframe[data-src]')) {
		if (frame.closest('.phone')) {
			frame.addEventListener('load', () => hideScrollbars(/** @type {HTMLIFrameElement} */ (frame)));
		}
		frame.setAttribute('src', frame.getAttribute('data-src') || '');
	}
}

/**
 * Phones show no scrollbars. The app is on the same site, so the page may add a style to it.
 * @param {HTMLIFrameElement} frame
 */
function hideScrollbars(frame) {
	const doc = frame.contentDocument;
	if (!doc || doc.getElementById('demo-no-scrollbars')) return;
	const style = doc.createElement('style');
	style.id = 'demo-no-scrollbars';
	style.textContent = '* { scrollbar-width: none; } ::-webkit-scrollbar { display: none; }';
	doc.head.append(style);
}

// ── Keeping the panels up to date ────────────────────────────────────────────────────────

/** @type {any} the last answer from /demo-world/state */
let world = null;

async function refreshWorld() {
	const response = await fetch('/demo-world/state');
	if (!response.ok) throw new Error(`The pretend vault answered ${response.status}`);
	world = await response.json();
	showCounters();
	showPc();
	showPhone();
}

/**
 * Sets a counter, with a small bump when it changed.
 * @param {string} name
 * @param {string} text
 */
function setCounter(name, text) {
	const element = $(`[data-count="${name}"]`);
	if (element.textContent === text) return;
	const hadValue = element.textContent !== '–';
	element.textContent = text;
	if (hadValue) {
		element.classList.remove('bump');
		void element.offsetWidth; // restart the animation
		element.classList.add('bump');
	}
}

function showCounters() {
	setCounter('vault', String(world.vault.items));
	setCounter('pc', String(world.pc.files.length));
	setCounter('phone', String(world.phone.files));
	setCounter('freed', world.freedBytes ? formatBytes(world.freedBytes) : '0 MB');
}

function showPc() {
	$('#pc-folder').textContent = world.pc.folder;

	const list = $('#pc-files');
	list.replaceChildren();
	if (world.pc.files.length === 0) {
		const empty = document.createElement('li');
		empty.className = 'empty';
		empty.textContent = 'The folder is empty.';
		list.append(empty);
	}
	for (const file of world.pc.files) {
		const row = document.createElement('li');
		const isVideo = /\.(mp4|webm)$/i.test(file.name);
		const preview = document.createElement(isVideo ? 'span' : 'img');
		if (preview instanceof HTMLImageElement) {
			preview.src = `/demo-device/pc/file?path=${encodeURIComponent(`${world.pc.folder}\\${file.name}`)}`;
			preview.alt = '';
			preview.loading = 'lazy';
		} else {
			preview.className = 'video-icon';
			preview.textContent = '▶';
		}
		const name = document.createElement('span');
		name.className = 'name';
		name.textContent = file.name;
		const size = document.createElement('span');
		size.className = 'size';
		size.textContent = formatBytes(file.size);
		row.append(preview, name, size);
		list.append(row);
	}

	const { count, bytes } = world.pc.recycled;
	$('#pc-recycled').textContent = count ? `${plural(count, 'file')}, ${formatBytes(bytes)}` : 'empty';
}

function showPhone() {
	$('#phone-count').textContent = plural(world.phone.files, 'photo');
	const { count, bytes } = world.phone.deleted;
	$('#phone-deleted').textContent = count ? `${plural(count, 'item')}, ${formatBytes(bytes)}` : 'nothing yet';
}

/** The "Drop a photo in the folder" and "Take a photo" buttons: one per spare sample. */
function showSamplePickers() {
	const spares = world.samples.filter((/** @type {any} */ sample) => sample.spare);
	for (const picker of document.querySelectorAll('.sample-picker')) {
		const device = picker.getAttribute('data-device');
		picker.replaceChildren(
			...spares.map((/** @type {any} */ sample) => {
				const button = document.createElement('button');
				button.type = 'button';
				button.title = device === 'pc' ? `Copy ${sample.file.split('/').pop()} into the folder` : 'Take this photo';
				const image = document.createElement('img');
				image.src = `/demo-samples/${sample.thumb}`;
				image.alt = sample.tags.join(', ');
				button.append(image);
				button.addEventListener('click', () => addSample(device, sample.id, button));
				return button;
			})
		);
	}
}

/**
 * Puts a sample photo on the pretend PC or phone.
 * @param {string | null} device  "pc" or "phone"
 * @param {string} sampleId
 * @param {HTMLButtonElement} button
 */
async function addSample(device, sampleId, button) {
	button.disabled = true;
	try {
		await fetch(`/demo-device/${device}/add`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ sampleId })
		});
		await refreshWorld();
	} finally {
		button.disabled = false;
	}
}

/** Listens to the pretend world: any change refreshes the panels (Observer pattern). */
function followChanges() {
	const channel = new BroadcastChannel(CHANNEL_NAME);
	/** @type {number | undefined} */
	let timer;
	channel.addEventListener('message', ({ data }) => {
		if (data?.type === 'vault-changed') $('#web-fresh').hidden = false;
		clearTimeout(timer);
		timer = window.setTimeout(() => refreshWorld().catch(console.error), 150);
	});
}

// ── The website frame ────────────────────────────────────────────────────────────────────

function wireWebsiteFrame() {
	const frame = /** @type {HTMLIFrameElement} */ ($('#web-frame'));
	const reload = () => {
		$('#web-fresh').hidden = true;
		frame.contentWindow?.location.reload();
	};
	$('#web-reload').addEventListener('click', reload);
	$('#web-fresh').addEventListener('click', reload);

	// Show the website's current path in the pretend address bar.
	window.setInterval(() => {
		try {
			const { pathname, search } = frame.contentWindow?.location || {};
			if (pathname) $('#web-path').textContent = `${pathname}${search || ''}`;
		} catch {
			// not loaded yet
		}
	}, 500);
}

// ── Scaling the apps to fit ──────────────────────────────────────────────────────────────
//
// Each app keeps its full size (data-width × data-height) and is scaled down as a whole when
// the page is narrower, so it looks the same as on a real screen.

function fitFrames() {
	for (const frame of document.querySelectorAll('.frame')) {
		const box = /** @type {HTMLElement} */ (frame);
		const iframe = /** @type {HTMLIFrameElement} */ (box.querySelector('iframe'));
		const width = Number(box.dataset.width);
		const height = Number(box.dataset.height);

		// A phone also fits the window's height (with its status bar and edge), so it is seen whole.
		const inPhone = box.closest('.phone');
		const room = inPhone
			? Math.min((box.closest('.stage')?.clientWidth || width) - 24, ((window.innerHeight - 120) / (height + 54)) * width)
			: box.parentElement?.clientWidth || width;
		const scale = Math.min(1, room / width);

		box.style.width = inPhone ? `${width * scale}px` : '100%';
		box.style.height = `${height * scale}px`;
		iframe.style.width = `${width}px`;
		iframe.style.height = `${height}px`;
		iframe.style.transform = `scale(${scale})`;
	}
}

// ── Buttons and links ────────────────────────────────────────────────────────────────────

/** "Start over": puts every sample back and forgets the apps' settings. */
async function startOver() {
	const button = /** @type {HTMLButtonElement} */ ($('#start-over'));
	button.disabled = true;
	await fetch('/demo-world/reset', { method: 'POST' });
	for (const key of Object.keys(localStorage)) {
		if (key.startsWith('onefold') || key.startsWith('hg.')) localStorage.removeItem(key);
	}
	await forgetPhoneUploads();
	location.reload();
}

/**
 * The phone app keeps its list of uploads in its own IndexedDB database. Without this, rows
 * saved before Start over would stay on the phone and point at files the vault no longer has.
 */
async function forgetPhoneUploads() {
	// The phone frame holds the database open, and an open database cannot be deleted.
	for (const frame of document.querySelectorAll('iframe')) frame.remove();

	await new Promise((resolve) => {
		const request = indexedDB.deleteDatabase('onefold-mobile');
		request.onsuccess = request.onerror = request.onblocked = () => resolve(undefined);
	});
}

/** Shows the links set in SITE_LINKS, and the sections that need them. */
function showLinks() {
	for (const link of document.querySelectorAll('[data-link]')) {
		const name = /** @type {keyof typeof SITE_LINKS} */ (link.getAttribute('data-link'));
		const url = SITE_LINKS[name];
		/** @type {HTMLAnchorElement} */ (link).hidden = !url;
		if (url && name !== 'video') link.setAttribute('href', url);
	}
	for (const sentence of document.querySelectorAll('[data-link-sentence]')) {
		/** @type {HTMLElement} */ (sentence).hidden = !SITE_LINKS.video;
	}

	if (SITE_LINKS.video) {
		$('#video').hidden = false;
		const isFile = /\.(mp4|webm)(\?|$)/i.test(SITE_LINKS.video);
		const player = document.createElement(isFile ? 'video' : 'iframe');
		player.setAttribute('src', SITE_LINKS.video);
		if (player instanceof HTMLVideoElement) {
			player.controls = true;
			player.preload = 'metadata';
		} else {
			player.setAttribute('title', 'Onefold walkthrough');
			player.setAttribute('allow', 'fullscreen; picture-in-picture');
		}
		$('#video-box').append(player);
	}
	$('#downloads').hidden = !SITE_LINKS.releases && !SITE_LINKS.source;
}

/** When the demo cannot run here: say so, and hide the apps. */
function showUnsupported() {
	$('#unsupported').hidden = false;
	for (const step of document.querySelectorAll('.step')) /** @type {HTMLElement} */ (step).hidden = true;
}

// ── Start ────────────────────────────────────────────────────────────────────────────────

async function start() {
	showLinks();
	fitFrames();
	new ResizeObserver(fitFrames).observe(document.body);

	try {
		if (!('serviceWorker' in navigator)) throw new Error('No service workers in this browser');
		await startPretendVault();
		prepareAppSettings();
		await refreshWorld();
	} catch (error) {
		console.error('The demo could not start', error);
		showUnsupported();
		$('#loading').classList.add('done');
		return;
	}

	showSamplePickers();
	followChanges();
	wireWebsiteFrame();
	$('#start-over').addEventListener('click', startOver);
	openApps();
	$('#loading').classList.add('done');
}

start();
