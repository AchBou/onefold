import { CHANNEL_NAME } from './config.js';

// Announces changes in the pretend world (Observer pattern), so every open page can react:
//
// - the desktop app's folder watcher hears "pc-changed" (like a real file system event)
// - the demo page updates its counters on any of them
//
// Messages: { type: 'pc-changed', paths: string[] } | { type: 'phone-changed' }
//         | { type: 'vault-changed' } | { type: 'world-reset' }

const channel = new BroadcastChannel(CHANNEL_NAME);

/** @param {{ type: string, [key: string]: any }} message */
export function announce(message) {
  channel.postMessage(message);
}
