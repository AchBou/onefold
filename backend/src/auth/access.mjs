import { pairedDevice, phoneSession, webVisitor } from './caller-strategies.mjs';

// Which callers may use a route.
//
// Routes pick one of these lists instead of writing their own checks, so the rules for the
// whole API can be read in one place:
//
// | Access           | Accepts                    | Used by                                  |
// |------------------|----------------------------|------------------------------------------|
// | Access.WEB       | the website (CloudFront)   | website browse, item and tag reads       |
// | Access.PHONE     | phone sessions             | phone browse, item and tag reads         |
// | Access.DEVICE    | paired devices             | delete, restore, tags, Watch, devices    |
// | Access.UPLOADER  | paired devices and phones  | upload signing, register, integrity      |

export const Access = Object.freeze({
  WEB: Object.freeze([webVisitor]),
  PHONE: Object.freeze([phoneSession]),
  DEVICE: Object.freeze([pairedDevice]),
  UPLOADER: Object.freeze([pairedDevice, phoneSession])
});

/**
 * Tries each strategy in order and returns the first caller that one recognises, or null
 * when none does. Errors (for example, the secret could not be read) are left to the caller,
 * so a broken setup answers 500 rather than a misleading 401.
 */
export async function identifyCaller(event, strategies) {
  for (const strategy of strategies) {
    const caller = await strategy.identify(event);
    if (caller) {
      return caller;
    }
  }

  return null;
}
