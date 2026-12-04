// Writes src/lib/generated/privateConfig.js before `npm run dev` and `npm run build`.
//
// mobile.private.json is optional. Without it the app asks for the vault address on its first
// screen, which is what a shared build wants. With it, its apiBaseUrl is built in as the
// starting address, which saves typing it on your own development phone.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const appRoot = process.cwd();
const sourcePath = path.join(appRoot, 'mobile.private.json');
const outputDir = path.join(appRoot, 'src', 'lib', 'generated');
const outputPath = path.join(outputDir, 'privateConfig.js');

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Reads mobile.private.json, or returns an empty config when there is none. */
async function readConfig() {
  if (!existsSync(sourcePath)) {
    console.log('No mobile.private.json: the app will ask for the vault address on first launch.');
    return { apiBaseUrl: '' };
  }

  let parsed;
  try {
    parsed = JSON.parse(await readFile(sourcePath, 'utf8'));
  } catch (error) {
    fail(`Failed to read ${sourcePath}. ${error instanceof Error ? error.message : String(error)}`);
  }

  const apiBaseUrl = parsed?.apiBaseUrl ?? '';
  if (typeof apiBaseUrl !== 'string' || (apiBaseUrl && !apiBaseUrl.startsWith('http'))) {
    fail('apiBaseUrl in mobile.private.json must be a web address, e.g. https://vault.example.com');
  }

  if ('writeApiKey' in parsed) {
    console.warn('mobile.private.json still has writeApiKey. It is no longer used and is not copied into the app; delete it.');
  }

  // Only the address is built into the app. Uploads use the passphrase session.
  return { apiBaseUrl };
}

async function main() {
  const config = await readConfig();
  const fileContents = `export const mobilePrivateConfig = ${JSON.stringify(config, null, 2)};\n`;

  await mkdir(outputDir, { recursive: true });
  await writeFile(outputPath, fileContents, 'utf8');
  console.log(`Prepared private mobile config at ${outputPath}`);
}

await main();
