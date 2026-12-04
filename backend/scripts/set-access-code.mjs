#!/usr/bin/env node
// Sets the passphrase for the web and mobile access screens.
//
//   npm run set-access-code                      prompt, hash, store in the app secret
//   npm run set-access-code -- --print-only      prompt and print the hash, store nothing
//   npm run set-access-code -- --remove-plaintext  also delete the legacy readAccessCode field
//   npm run check-access-code                    type a passphrase and see if it matches what is stored
//   Options: --secret-id <arn>  --stack <name>  --region <region>
//
// From PowerShell, npm may swallow "--"; run node ./scripts/set-access-code.mjs --flag directly instead.
//
// The passphrase never leaves this machine; only its scrypt hash is stored.
import {
  GetSecretValueCommand,
  PutSecretValueCommand,
  SecretsManagerClient
} from '@aws-sdk/client-secrets-manager';
import {
  hashPassphrase,
  plaintextCodeMatches,
  verifyPassphrase
} from '../src/auth/passphrase-hash.mjs';
import { secretNames } from './bootstrap-secrets.mjs';
import { askHidden, askNewPassphrase } from './lib/prompts.mjs';
import { parseArgs, readSamconfig, resolveRegion } from './lib/stack-config.mjs';

/** The app secret is named after the stack: <stack>/app-secrets (see template.yaml). */
function resolveSecretId(args) {
  if (args.values['secret-id']) {
    return args.values['secret-id'];
  }
  const stackName = args.values.stack || readSamconfig().stackName || 'onefold';
  return secretNames(stackName).appSecrets;
}

async function checkStoredPassphrase(args) {
  const secretId = resolveSecretId(args);
  const client = new SecretsManagerClient({ region: resolveRegion(args) });
  const current = await client.send(new GetSecretValueCommand({ SecretId: secretId }));
  const secret = JSON.parse(current.SecretString || '{}');
  const typed = await askHidden('Passphrase to check: ');

  if (secret.readAccessCodeHash) {
    const matches = await verifyPassphrase(typed, secret.readAccessCodeHash);
    console.log(matches
      ? '\nMATCH: this is the stored passphrase. The login page accepts it (within 1 minute of a change).'
      : '\nNO MATCH: this is not the stored passphrase.');
    if (!matches && plaintextCodeMatches(typed, secret.readAccessCode)) {
      console.log('That is the old plaintext code, which stops working once a passphrase hash is set.');
    }
    return;
  }

  console.log(plaintextCodeMatches(typed, secret.readAccessCode)
    ? '\nMATCH: no passphrase hash is set yet; this is the old plaintext code.'
    : '\nNO MATCH: no passphrase hash is set yet, and this is not the old plaintext code either.');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.flags.has('check')) {
    await checkStoredPassphrase(args);
    return;
  }

  const passphrase = await askNewPassphrase();
  const hash = await hashPassphrase(passphrase);

  if (args.flags.has('print-only')) {
    console.log(`\nreadAccessCodeHash:\n${hash}`);
    return;
  }

  const secretId = resolveSecretId(args);
  const client = new SecretsManagerClient({ region: resolveRegion(args) });
  const current = await client.send(new GetSecretValueCommand({ SecretId: secretId }));
  const secret = JSON.parse(current.SecretString || '{}');

  secret.readAccessCodeHash = hash;
  if (args.flags.has('remove-plaintext')) {
    delete secret.readAccessCode;
  }

  await client.send(new PutSecretValueCommand({
    SecretId: secretId,
    SecretString: JSON.stringify(secret)
  }));

  console.log('\nPassphrase updated. It takes effect within 1 minute; no deploy needed.');
  if (args.flags.has('remove-plaintext')) {
    console.log('The old plaintext readAccessCode field was removed.');
  } else if (typeof secret.readAccessCode === 'string') {
    console.log('The old plaintext readAccessCode is no longer used. Remove it with --remove-plaintext when ready.');
  }
}

main().catch((error) => {
  console.error(`\n${error.message || error}`);
  process.exitCode = 1;
});
