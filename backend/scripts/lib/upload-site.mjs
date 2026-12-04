// Uploads the built website to its bucket and tells CloudFront to drop its old copy.
// Works like `aws s3 sync --delete`, so deploying needs no AWS CLI.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { DeleteObjectsCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml'
};

/** Every file under a folder, as paths relative to it with "/" separators. */
async function listFiles(root) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}

/** Every key in the bucket. */
async function listKeys(s3, bucket) {
  const keys = [];
  let token;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }));
    keys.push(...(page.Contents || []).map((object) => object.Key));
    token = page.NextContinuationToken;
  } while (token);
  return keys;
}

/**
 * SvelteKit puts fingerprinted files under _app/immutable/: their names change with their
 * content, so browsers may keep them forever. Everything else is checked on every visit.
 */
function cacheControlFor(key) {
  return key.startsWith('_app/immutable/') ? 'public, max-age=31536000, immutable' : 'no-cache';
}

/**
 * @param {{ buildDir: string, bucket: string, distributionId: string, region: string }} options
 */
export async function uploadSite({ buildDir, bucket, distributionId, region }) {
  const s3 = new S3Client({ region });
  const files = await listFiles(buildDir);

  for (const key of files) {
    await s3.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: await readFile(path.join(buildDir, key)),
      ContentType: CONTENT_TYPES[path.extname(key).toLowerCase()] || 'application/octet-stream',
      CacheControl: cacheControlFor(key)
    }));
  }

  // Remove files left over from older builds.
  const current = new Set(files);
  const stale = (await listKeys(s3, bucket)).filter((key) => !current.has(key));
  for (let start = 0; start < stale.length; start += 1000) {
    await s3.send(new DeleteObjectsCommand({
      Bucket: bucket,
      Delete: { Objects: stale.slice(start, start + 1000).map((Key) => ({ Key })) }
    }));
  }

  // CloudFront is global; its API ignores the region.
  await new CloudFrontClient({ region }).send(new CreateInvalidationCommand({
    DistributionId: distributionId,
    InvalidationBatch: { CallerReference: `deploy-${Date.now()}`, Paths: { Quantity: 1, Items: ['/*'] } }
  }));

  return { uploaded: files.length, removed: stale.length };
}
