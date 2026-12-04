#!/usr/bin/env node
// Deploys a whole Onefold vault into your AWS account with one command:
//
//   npm run deploy
//   Options: --stack <name>        default "onefold"
//            --region <region>     asked the first time, then remembered in samconfig.toml
//            --domain <hostname>   optional, your own hostname (needs --certificate)
//            --certificate <arn>   ACM certificate in us-east-1 covering --domain
//            --skip-web            deploy the backend only
//
// Steps:
//   1. Secrets      create the passphrase hash and signing keys if missing (bootstrap-secrets.mjs)
//   2. Backend      sam build + sam deploy (buckets, tables, functions, CloudFront)
//   3. Website      build apps/web and upload it to the stack's website bucket
//
// Needs the AWS SAM CLI and AWS credentials (e.g. `aws configure`). Running it again
// updates the vault and keeps its data, passphrase and paired devices.
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootstrapSecrets } from './bootstrap-secrets.mjs';
import { ask } from './lib/prompts.mjs';
import { describeStack, parseArgs, readSamconfig } from './lib/stack-config.mjs';
import { uploadSite } from './lib/upload-site.mjs';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = resolve(backendDir, '..', 'apps', 'web');
const samconfigPath = resolve(backendDir, 'samconfig.toml');

// ==========================================================================================
// Small helpers
// ==========================================================================================

/**
 * Runs a command and waits for it, showing its output. Fails when it fails.
 * On Windows `sam` and `npm` are .cmd files, which only cmd.exe can start.
 */
function run(command, args, { cwd = backendDir } = {}) {
  const [program, programArgs] = process.platform === 'win32'
    ? ['cmd.exe', ['/d', '/c', command, ...args]]
    : [command, args];
  return new Promise((resolvePromise, reject) => {
    const child = spawn(program, programArgs, { cwd, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`"${command} ${args.join(' ')}" failed (exit code ${code}).`));
    });
  });
}

function step(title) {
  console.log(`\n=== ${title} ${'='.repeat(Math.max(0, 70 - title.length))}`);
}

/**
 * samconfig.toml remembers the stack and region, so later `npm run deploy`, `sam:deploy`,
 * `set-access-code` and `unlock-logins` find the stack by themselves. Written only when
 * missing, so your own edits are kept.
 */
function writeSamconfigIfMissing({ stackName, region }) {
  if (existsSync(samconfigPath)) return;
  writeFileSync(samconfigPath, [
    'version = 0.1',
    '',
    '[default.global.parameters]',
    `stack_name = "${stackName}"`,
    `region = "${region}"`,
    '',
    '[default.deploy.parameters]',
    'capabilities = "CAPABILITY_IAM"',
    'confirm_changeset = false',
    'fail_on_empty_changeset = false',
    'resolve_s3 = true',
    ''
  ].join('\n'));
  console.log(`Saved the stack name and region in ${samconfigPath}.`);
}

// ==========================================================================================
// The settings
// ==========================================================================================

async function readSettings() {
  const args = parseArgs(process.argv.slice(2));
  const saved = readSamconfig();

  const stackName = args.values.stack || saved.stackName || 'onefold';
  let region = args.values.region || saved.region || process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || '';
  if (!region) {
    region = await ask('AWS region to deploy to [us-east-1]: ', 'us-east-1');
  }

  const domain = args.values.domain || '';
  const certificate = args.values.certificate || '';
  if (domain && !certificate) {
    throw new Error('--domain needs --certificate <arn>: an ACM certificate in us-east-1 that covers it.');
  }

  return { stackName, region, domain, certificate, skipWeb: args.flags.has('skip-web') };
}

// ==========================================================================================
// The steps
// ==========================================================================================

async function deployBackend({ stackName, region, domain, certificate }) {
  await run('npm', ['run', 'cloudfront:sync']);
  await run('npm', ['run', 'build']);

  const deployArgs = [
    'deploy',
    '--stack-name', stackName,
    '--region', region,
    '--resolve-s3',
    '--capabilities', 'CAPABILITY_IAM',
    '--no-confirm-changeset',
    '--no-fail-on-empty-changeset'
  ];
  if (domain) {
    deployArgs.push('--parameter-overrides', `DomainName=${domain}`, `CertificateArn=${certificate}`);
  }
  await run('sam', deployArgs);
}

async function deployWebsite({ stackName, region }) {
  const { outputs } = await describeStack({ values: { stack: stackName, region }, flags: new Set() });

  if (!existsSync(resolve(webDir, 'node_modules'))) {
    await run('npm', ['ci'], { cwd: webDir });
  }
  await run('npm', ['run', 'build'], { cwd: webDir });
  // Unknown paths get the app shell, which shows its own "not found" page.
  await copyFile(resolve(webDir, 'build', '200.html'), resolve(webDir, 'build', '404.html'));

  const result = await uploadSite({
    buildDir: resolve(webDir, 'build'),
    bucket: outputs.FrontendBucketName,
    distributionId: outputs.ProtectedReadDistributionId,
    region
  });
  console.log(`Uploaded ${result.uploaded} files, removed ${result.removed} old ones.`);
  return outputs;
}

async function main() {
  const settings = await readSettings();
  console.log(`Deploying Onefold stack "${settings.stackName}" to ${settings.region}.`);

  step('1/3 Secrets');
  await bootstrapSecrets(settings);
  writeSamconfigIfMissing(settings);

  step('2/3 Backend (the first deploy takes 5-15 minutes, mostly CloudFront)');
  await deployBackend(settings);

  let outputs;
  if (settings.skipWeb) {
    ({ outputs } = await describeStack({ values: { stack: settings.stackName, region: settings.region }, flags: new Set() }));
  } else {
    step('3/3 Website');
    outputs = await deployWebsite(settings);
  }

  step('Done');
  console.log(`Your vault:  ${outputs.VaultUrl}`);
  console.log('\nConnect the apps to it:');
  console.log(`  Desktop  apps/desktop/.env            VITE_API_BASE_URL=${outputs.VaultApiUrl}`);
  console.log(`  Phone    apps/mobile/mobile.private.json   "apiBaseUrl": "${outputs.VaultApiUrl}"`);
  console.log('\nChange the passphrase any time with: npm run set-access-code');
}

main().catch((error) => {
  console.error(`\nDeploy stopped: ${error.message || error}`);
  process.exitCode = 1;
});
