import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getBucketName, getBucketRegion, getMobileSignedUrlTtlSeconds } from '../config/env.mjs';
import { isValidImageExt, normalizeImageExt } from './media-rules.mjs';
import { originalObjectKey, thumbnailObjectKey } from './storage.mjs';

// Signed media links for the apps.
//
// The website reads media through CloudFront with signed cookies. The phone and desktop
// apps have no cookies, so each item they receive carries two short-lived S3 links instead
// (valid for MOBILE_SIGNED_URL_TTL_SECONDS, 15 minutes by default).

const s3Client = new S3Client({ region: getBucketRegion() });

async function signDownloadUrl(key, expiresIn) {
  const command = new GetObjectCommand({ Bucket: getBucketName(), Key: key });
  return getSignedUrl(s3Client, command, { expiresIn });
}

/**
 * Returns a copy of the item with `fileUrl` and `thumbnailUrl` added.
 * Throws when the item has no id or no valid extension: such an item cannot be shown.
 */
export async function withSignedMediaLinks(item) {
  const id = item?.id;
  const ext = normalizeImageExt(item?.ext);
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('Missing item id');
  }
  if (!isValidImageExt(ext)) {
    throw new Error('Missing or invalid item extension');
  }

  const expiresIn = getMobileSignedUrlTtlSeconds();
  const [fileUrl, thumbnailUrl] = await Promise.all([
    signDownloadUrl(originalObjectKey(id, ext), expiresIn),
    signDownloadUrl(thumbnailObjectKey(id), expiresIn)
  ]);

  return { ...item, id, ext, fileUrl, thumbnailUrl };
}
