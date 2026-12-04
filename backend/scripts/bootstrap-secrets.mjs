#!/usr/bin/env node
// Creates the secrets a Onefold stack needs, before its first deploy.
//
//   npm run bootstrap-secrets                 (npm run deploy runs this for you)
//   Options: --stack <name>  --region <region>
//
// The stack looks them up by name (see the top of template.yaml):
//
//   Secrets Manager  <stack>/app-secrets             passphrase hash + two random keys
//   Secrets Manager  <stack>/cloudfront-private-key  signs the website's access cookies
//   SSM parameter    /<stack>/cloudfront-public-key  lets CloudFront check those cookies
//
// Safe to run again: anything that already exists is kept as it is, so running it never
// changes your passphrase or signs anyone out. Only missing pieces are created.
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  CreateSecretCommand,
  GetSecretValueCommand,
  PutSecretValueCommand,
  ResourceNotFoundException,
  SecretsManagerClient
} from '@aws-sdk/client-secrets-manager';
import { GetParameterCommand, ParameterNotFound, PutParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { hashPassphrase } from '../src/auth/passphrase-hash.mjs';
import { askNewPassphrase } from './lib/prompts.mjs';
import { parseArgs, readSamconfig, resolveRegion } from './lib/stack-config.mjs';

/** The names the stack expects. */
export function secretNames(stackName) {
  return {
    appSecrets: `${stackName}/app-secrets`,
    privateKey: `${stackName}/cloudfront-private-key`,
    publicKey: `/${stackName}/cloudfront-public-key`
  };
}

/** A long random value for a signing key. */
function randomKey() {
  return crypto.randomBytes(32).toString('base64url');
}

// --- Reading what exists ---------------------------------------------------------------------

/** The secret's text, or null when there is no such secret. */
async function readSecret(client, name) {
  try {
    const result = await client.send(new GetSecretValueCommand({ SecretId: name }));
    return result.SecretString ?? '';
  } catch (error) {
    if (error instanceof ResourceNotFoundException) return null;
    throw error;
  }
}

/** The parameter's value, or null when there is no such parameter. */
async function readParameter(client, name) {
  try {
    const result = await client.send(new GetParameterCommand({ Name: name }));
    return result.Parameter?.Value ?? '';
  } catch (error) {
    if (error instanceof ParameterNotFound) return null;
    throw error;
  }
}

// --- The two pieces --------------------------------------------------------------------------

/**
 * The RSA key pair for the website's signed cookies: the private half in Secrets Manager
 * (only the login function reads it), the public half in SSM (CloudFront reads it).
 */
async function ensureCookieKeys({ secrets, ssm, names }) {
  const privateKey = await readSecret(secrets, names.privateKey);
  const publicKey = await readParameter(ssm, names.publicKey);

  if (privateKey !== null && publicKey !== null) {
    console.log('  Cookie signing key: already set up, kept.');
    return;
  }
  if (privateKey !== null || publicKey !== null) {
    // Making a new half would not match the other one, and logins would fail.
    const missing = privateKey === null ? `secret ${names.privateKey}` : `parameter ${names.publicKey}`;
    throw new Error(`Only half of the cookie key pair exists: ${missing} is missing. ` +
      'Delete the other half too, then run this again to make a fresh pair.');
  }

  const pair = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  await secrets.send(new CreateSecretCommand({
    Name: names.privateKey,
    Description: 'Onefold: signs the access cookies of the website',
    SecretString: pair.privateKey
  }));
  await ssm.send(new PutParameterCommand({
    Name: names.publicKey,
    Description: 'Onefold: checks the access cookies of the website',
    Type: 'String',
    Value: pair.publicKey
  }));
  console.log('  Cookie signing key: created.');
}

/**
 * The app secret: the passphrase hash, the key CloudFront proves itself with to the API,
 * and the key that signs phone sessions. Asks for a passphrase only when none is set.
 */
async function ensureAppSecrets({ secrets, names }) {
  const existing = await readSecret(secrets, names.appSecrets);
  const values = existing ? JSON.parse(existing) : {};
  const before = JSON.stringify(values);

  values.readOriginSecret ||= randomKey();
  values.mobileReadTokenSecret ||= randomKey();
  if (!values.readAccessCodeHash && !values.readAccessCode) {
    console.log('\n  Choose the passphrase that opens your vault (website, phone, pairing a PC).');
    values.readAccessCodeHash = await hashPassphrase(await askNewPassphrase());
  }

  if (existing === null) {
    await secrets.send(new CreateSecretCommand({
      Name: names.appSecrets,
      Description: 'Onefold: passphrase hash and signing keys',
      SecretString: JSON.stringify(values)
    }));
    console.log('  App secret: created.');
  } else if (JSON.stringify(values) !== before) {
    await secrets.send(new PutSecretValueCommand({ SecretId: names.appSecrets, SecretString: JSON.stringify(values) }));
    console.log('  App secret: missing values added, the rest kept.');
  } else {
    console.log('  App secret: already set up, kept.');
  }
}

/**
 * Makes sure every secret of the stack exists.
 * @param {{ stackName: string, region: string }} target
 */
export async function bootstrapSecrets({ stackName, region }) {
  const names = secretNames(stackName);
  const secrets = new SecretsManagerClient({ region });
  const ssm = new SSMClient({ region });

  console.log(`Secrets for stack "${stackName}" in ${region}:`);
  await ensureCookieKeys({ secrets, ssm, names });
  await ensureAppSecrets({ secrets, names });
}

// Run directly: npm run bootstrap-secrets
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  const stackName = args.values.stack || readSamconfig().stackName || 'onefold';
  const region = resolveRegion(args);
  if (!region) {
    console.error('Which region? Pass --region <region> (e.g. --region us-west-2).');
    process.exit(1);
  }
  bootstrapSecrets({ stackName, region }).catch((error) => {
    console.error(`\n${error.message || error}`);
    process.exitCode = 1;
  });
}
