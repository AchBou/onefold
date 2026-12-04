# Onefold Backend

AWS SAM backend for Onefold metadata, randomized browse, asset integrity checks, and presigned uploads.

## Current Responsibilities

- Store image and video metadata in DynamoDB keyed by `ownerId` + SHA-256 `id`
- Maintain `status` and `randomKey` fields for random discovery
- Serve protected read endpoints for item lookup, random item lookup, randomized browse, and mobile read sessions
- Validate upload requests and issue presigned S3 URLs for originals and thumbnails
- Check whether metadata, originals, and thumbnails exist for repair flows
- Expose a unified CloudFront entrypoint for the static frontend, `/api/*`, and the media folders under `/u/*`
- Redirect-gate frontend routes with a CloudFront Function and enforce signed cookies on API and media routes
- Issue CloudFront signed cookies after a shared access code is submitted to `/auth/session`

## Project Layout

- `src/functions/`: the three Lambda entry points (`auth`, `read`, `write`), each a route table
- `src/handlers/`: route handlers grouped by feature
- `src/lib/`: shared validation, auth, and HTTP helpers
- `__tests__/`: Jest unit tests
- `events/`: sample HTTP API v2 events, one per function (`sam local invoke ReadFunction -e events/read-get-by-id.json --env-vars env.json`)
- `template.yaml`: SAM stack definition
- `env.example.json`: local SAM environment example

## Functions

The API runs on three Lambdas (arm64, 512 MB, 10 s timeout; write is 15 s):

- `AuthFunction`: `/auth/session` and `/auth/mobile/session`
- `ReadFunction`: every `GET` gallery route, web and mobile
- `WriteFunction`: register, sign upload, integrity and delete

Each one dispatches on the HTTP API route key (`event.routeKey`, e.g. `GET /api/{id}`) through `src/lib/router.mjs`. To add a route, add it both as an `HttpApi` event on the function in `template.yaml` and to the route table in `src/functions/*.mjs`; `__tests__/unit/template-policies.test.mjs` fails if the two disagree.

## API Surface

Web read endpoints:

- `GET /api/{id}`
- `GET /api/get-random-image`
- `GET /api/browse/random`

Mobile read endpoints:

- `POST /auth/mobile/session`
- `GET /api/mobile/{id}`
- `GET /api/mobile/browse/random`

Access endpoints (the vault passphrase):

- `POST /auth/session`: website login, sets signed CloudFront cookies
- `POST /auth/mobile/session`: phone login, returns a one-hour session token
- `POST /auth/devices` with `{ code, name }`: pairs a device (the desktop app) and returns its own long-lived token, once
- `GET /auth/vault`: no login; answers `{ service: "onefold", apiVersion: 1 }` so an app can check a typed vault address before asking for the passphrase

Device endpoints (paired device only):

- `GET /api/devices`: paired devices, without secrets
- `DELETE /api/devices/{deviceId}`: signs a device out at once

Write and repair endpoints:

- `GET /api/assets/{id}/integrity`
- `POST /api`
- `POST /api/uploads/sign`
- `DELETE /api/assets/{id}`

Who may call what is listed in one table in `src/auth/access.mjs`. In short, upload routes accept a paired device or a phone session; tags, delete, restore and device management need a paired device:

```http
Authorization: Bearer ofd_<deviceId>.<secret>          (paired device)
Authorization: Bearer <token from POST /auth/mobile/session>   (phone)
```

Device tokens are random; the Devices table stores only their SHA-256, so a copy of the table cannot sign in.

For originals, `POST /api/uploads/sign` returns an `x-amz-checksum-sha256` header (the id's SHA-256 in base64). Send every returned header with the S3 `PUT`; S3 rejects the upload if the body does not hash to the id.

Current data contracts:

- canonical identifier: `id`
- owner: every item, file and device belongs to one (`src/config/owners.mjs`); one default owner, `owner`, for now
- item key: `ownerId` (partition) + `id` (sort)
- original object key: `u/<ownerId>/files/<hash>.<ext>`
- thumbnail object key: `u/<ownerId>/thumbnails/thumbnail-<hash>.jpeg`
- browse and Deleted index: `OwnerStatusIndex` on `ownerId` + `status`
- website answers carry `fileKey` and `thumbnailKey`; app answers carry signed `fileUrl` and `thumbnailUrl`; no answer includes `ownerId`

## Configuration

Use `env.example.json` as the starting point for local SAM environment values.

Required runtime env (the stack sets these on each function):

- `LOOKUP_TABLE`
- `DEVICES_TABLE`
- `BUCKET_NAME`
- `BUCKET_REGION`
- `CORS_ALLOWED_ORIGINS`
- `APP_SECRETS_SECRET_ARN` (deployed: the app secret's name, `<stack>/app-secrets`). Without it, local runs and tests read `READ_ORIGIN_SECRET`, `MOBILE_READ_TOKEN_SECRET` and `READ_ACCESS_CODE(_HASH)` from env instead.

SAM parameters, all optional:

- `DomainName` and `CertificateArn`: your own hostname and an ACM certificate for it in us-east-1. Leave both empty to use the distribution's `https://<id>.cloudfront.net` address.
- `AccessCookieTtlSeconds` (default `3600`), `MobileReadTokenTtlSeconds` (default `3600`), `MobileSignedUrlTtlSeconds` (default `900`)
- `LoginIpFailuresPerHour` (default `10`), `LoginGlobalFailuresPerHour` (default `100`)
- `AllowedCorsOrigins`: only local development needs these; the website is same-origin and the apps send requests natively

What the stack creates and owns:

- The upload bucket (originals and thumbnails): versioned, old versions kept 30 days, public access blocked, HTTPS only, kept if the stack is deleted
- The website bucket, read only by the CloudFront distribution
- The items table (`<stack>-items`, key `ownerId` + `id`, `OwnerStatusIndex`), the devices table and the login-attempts table
- The CloudFront distribution in front of the website, API and media, with its access-cookie key group

What it expects by name (created by `npm run bootstrap-secrets`, which `npm run deploy` runs for you):

- Secrets Manager `<stack>/app-secrets`, a JSON secret:
  - `readAccessCodeHash`: scrypt hash of the passphrase (set or change it with `npm run set-access-code`)
  - `readOriginSecret`: CloudFront sends it to the API, so web reads cannot be called on the raw `execute-api` hostname. CloudFront's copy is resolved at deploy time, so changing this field also needs a deploy.
  - `mobileReadTokenSecret`: signs the short-lived phone sessions from `POST /auth/mobile/session`
  - `readAccessCode`: legacy plaintext, only used while `readAccessCodeHash` is unset
- Secrets Manager `<stack>/cloudfront-private-key`: PEM private key that signs the website's access cookies
- SSM parameter `/<stack>/cloudfront-public-key`: the matching public key, which CloudFront uses to check them

Notes:

- Lambdas read the app secret at runtime (cached 1 minute), so values never appear in the Lambda console and changing one needs no deploy.
- There is no shared desktop key. Each PC pairs with the passphrase and gets its own token; remove a lost PC from the Devices panel of any other paired PC (or delete its row in the Devices table).
- Sessions are short on purpose (1 hour): this is a private vault, so the limit bounds what an unattended device exposes. Phone media URLs last 15 minutes before the app refreshes them.

## Local Development

Install dependencies and run tests:

```bash
npm install
npm run test
```

Build or run the local API. Each function is bundled with esbuild into one small file; run the build through npm so SAM finds the project's esbuild (bare `sam build` fails with "Cannot find esbuild"):

```bash
npm run build
sam local start-api
```

Convenience scripts:

```bash
npm run sam:dev
npm run sam:deploy
```

The local API uses the handler environment mappings in `env.json` or another SAM env file you provide.

## Deployment

You need the [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html), Node.js 22, and AWS credentials for your account (for example `aws configure`). Then:

```bash
cd backend
npm install
npm run deploy
```

`npm run deploy` (`scripts/deploy.mjs`):

1. **Secrets.** Creates the passphrase hash and signing keys if they are missing (`scripts/bootstrap-secrets.mjs`). The first run asks for the passphrase; later runs keep everything.
2. **Backend.** Runs `sam build` and `sam deploy` for the stack (default name `onefold`). The first deploy takes 5 to 15 minutes, mostly for CloudFront.
3. **Website.** Builds `apps/web`, uploads it to the stack's website bucket, and refreshes CloudFront.

It ends by printing your vault's address and the API URL for the desktop and phone apps. The first run asks for a region and saves it with the stack name in `samconfig.toml` (git-ignored), so later commands find the stack without flags.

Options: `--stack <name>`, `--region <region>`, `--domain <hostname> --certificate <arn>` for your own hostname, and `--skip-web` to deploy only the backend. From PowerShell, npm may swallow `--`; run `node ./scripts/deploy.mjs --flag` directly instead.

Running it again updates the vault in place and keeps its files, items, passphrase and paired devices.

Faster paths once the stack exists:

```bash
npm run sam:deploy   # backend only, same as deploy step 2
npm run sam:sync     # Lambda code only, no template changes
```

`sam:sync` updates deployed Lambda code without applying template changes and puts shared dependencies in a layer to reduce repeated uploads. Use a full deploy after changing `template.yaml`, parameters, IAM policies, API routes, environment variables or CloudFront resources.

Visitors open the `VaultUrl` output. Without the signed cookies CloudFront sends them to `/access`; a correct passphrase at `/auth/session` sets the cookies and redirects back into the app. The API and media paths require those cookies through CloudFront trusted key groups. The website and its media come from private buckets through Origin Access Control.

### Access passphrase and login limits

`POST /auth/session` (web), `POST /auth/mobile/session` (phone) and `POST /auth/devices` (pairing) all go through one login limiter (`src/auth/login-limiter.mjs`), backed by the stack's `LoginAttemptsTable`. It counts wrong passphrases at two levels:

- **Per address:** after `LoginIpFailuresPerHour` (default 10) wrong passphrases from one address in a clock hour, that address pauses for 1 hour and a `LOGIN_ADDRESS_LOCK` warning is logged. Everyone else can still log in. IPv6 addresses count by their /64 network, because one home or phone usually holds a whole /64.
- **Global backstop:** after `LoginGlobalFailuresPerHour` (default 100) wrong passphrases from all addresses together, every login pauses for 1 hour and a `LOGIN_GLOBAL_LOCK` warning is logged. It catches guessing spread over many addresses; it is set high because it locks the owner out too.
- If the limiter table cannot be reached, logins are refused (fail closed).
- `npm run unlock-logins` clears every counter and lock.

How the address is found (`src/auth/client-address.mjs`): calls straight to API Gateway use its `sourceIp`. Website calls come through CloudFront, which sends the visitor's address in `CloudFront-Viewer-Address`; that header is believed only on requests that also carry the CloudFront origin secret, so it cannot be forged by calling API Gateway directly. Addresses are stored as hashes, never as raw IPs, and the rows expire within a few hours.

The passphrase is case-insensitive and ignores extra spaces. Four or more random words are recommended.

Set or change it (prompts hidden, stores only the hash, live within 1 minute):

```bash
npm run set-access-code
npm run check-access-code                       # does a typed passphrase match the stored one?
node ./scripts/set-access-code.mjs --remove-plaintext   # also drop the legacy readAccessCode field
node ./scripts/set-access-code.mjs --print-only         # just print the hash
```

From PowerShell, call `node ./scripts/set-access-code.mjs` directly for flags; npm's PowerShell shim can swallow `--`.

Locked yourself out? Clear every counter and lock:

```bash
npm run unlock-logins
```

Both scripts find the stack from `samconfig.toml` (`stack_name`, `region`, written by `npm run deploy`) and use your AWS credentials. Override with `--stack`, `--region`, `--secret-id`, or `--table`.

## Storage and Upload Rules

The backend does not accept raw media bytes directly. Desktop and mobile clients must:

1. Compute SHA-256 and use it as `id`
2. Call `POST /api/uploads/sign`
3. Upload bytes to the returned S3 presigned URL (original and thumbnail)
4. Register metadata through `POST /api`

`POST /api` checks that both `u/<ownerId>/files/<id>.<ext>` and `u/<ownerId>/thumbnails/thumbnail-<id>.jpeg` exist before creating a new item, and returns `409` with `missing: ["original" | "thumbnail"]` otherwise, so browse never lists an item without its files. Re-registering an existing item returns it unchanged without the S3 check, which keeps retries and repair flows working.

Validation for `POST /api/uploads/sign` includes:

- valid `path`
- valid 64-character hex `id`
- supported extension
- exact MIME type match
- maximum byte length

The shared upload contract lives in `../../docs/upload-contract.md`.

## Random Browse and Random Item Behavior

`GET /api/get-random-image` and `GET /api/browse/random` both depend on items having:

- `status: "active"`
- a numeric `randomKey` (items without one are missing from the index)

`POST /api` currently sets both fields on new metadata writes. If existing data is imported into the table later, it must be backfilled with those fields before relying on random discovery.

Both endpoints read the owner's active items from `OwnerStatusIndex` per request (the collection is small: a few hundred items is a few read units):

- `get-random-image` picks one item uniformly. `randomKey` is only the index sort key now, so gaps between keys no longer bias the pick.
- `browse/random` orders items by `sha256(seed:id)`, with a new random seed per session. The cursor holds `{ seed, after }`, where `after` is the last position shown. An item added or removed mid-session does not reshuffle the rest, so nothing repeats or gets skipped. Cursors from the old `{ seed, segment, startKey }` format start a fresh shuffle; malformed cursors return 400.

If the collection grows into the tens of thousands, cache the item list per container or move to a stored shuffle.

## Verification

Run these checks when changing backend code or infrastructure:

- `npm run test`
- `npm run build`

For template changes that affect IAM, S3 permissions, or API routes, also verify the generated CloudFormation changeset before deployment.
