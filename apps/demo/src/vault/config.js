// Fixed facts about the pretend world the demo runs in. Everything here is shown to visitors
// (the passphrase is printed next to the phone), so none of it is a secret.

/** The owner folder every stored file lives in, like a real vault's "u/<ownerId>/". */
export const OWNER_ID = 'demo';

/** The vault passphrase visitors type on the phone (and the desktop, after "Start over"). */
export const DEMO_PASSPHRASE = 'onefold';

/** The desktop app's watched folder on the pretend PC. */
export const PC_FOLDER = 'C:\\Users\\you\\Pictures\\Onefold';

/** The PC that is already paired when the demo starts. */
export const SEEDED_DEVICE = Object.freeze({
  deviceId: 'demo-pc',
  name: 'Living room PC',
  token: 'demo-device-token-living-room-pc'
});

/** A phone session lasts a day here (an hour on a real vault), so visitors are not logged out mid-tour. */
export const PHONE_SESSION_SECONDS = 24 * 60 * 60;

/** Deleted items can be restored for this long, as on a real vault. */
export const RESTORE_WINDOW_DAYS = 30;

/** Where the sample photos and their list live, relative to the site root. */
export const SAMPLES_PATH = 'demo-samples/';

/** Name of the channel the pretend world announces changes on (see events.js). */
export const CHANNEL_NAME = 'onefold-demo';
