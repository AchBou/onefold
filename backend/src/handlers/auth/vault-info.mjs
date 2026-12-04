import { defineRoute } from '../../http/define-route.mjs';
import { jsonResponse } from '../../http/responses.mjs';

/** Bumped only if the apps' contract with the vault changes in a way old apps cannot follow. */
export const VAULT_API_VERSION = 1;

/**
 * GET /auth/vault
 *
 * Says "this is a Onefold vault", with no login. The apps call it when someone types a
 * vault address on first launch, to tell a typo or another website apart from a vault
 * before asking for the passphrase. It reveals nothing about the vault's contents.
 */
export const vaultInfoHandler = defineRoute({
  name: 'vaultInfo',
  method: 'GET',
  access: null,
  failureMessage: 'The vault could not answer. Try again later.',
  async handle({ event }) {
    return jsonResponse(200, { service: 'onefold', apiVersion: VAULT_API_VERSION }, event);
  }
});
