import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getBucketName, getBucketRegion, getMobileSignedUrlTtlSeconds } from '../config/env.mjs';
import { isValidImageExt, normalizeImageExt } from './media-rules.mjs';
import { originalObjectKey, thumbnailObjectKey } from './storage.mjs';

// How items point at their files in API answers. Two presenters, one per kind of client:
//
// - withMediaKeys (website): adds `fileKey` and `thumbnailKey`, the paths of the files under
//   CloudFront. The website loads them with its signed cookies.
// - withSignedMediaLinks (phone, desktop): the apps have no cookies, so each item carries
//   two short-lived S3 links instead (valid for MOBILE_SIGNED_URL_TTL_SECONDS, 15 minutes by
//   default).
//
// Either way, clients never build file paths themselves, so the storage layout can change
// in storage.mjs alone. `ownerId` is left out of answers: clients do not need it.

const s3Client = new S3Client({ region: getBucketRegion() });

async function signDownloadUrl(key, expiresIn) {
  const command = new GetObjectCommand({ Bucket: getBucketName(), Key: key });
  return getSignedUrl(s3Client, command, { expiresIn });
}

/**
 * The item without its owner, plus the S3 keys of its files.
 * Throws when the item has no id or no valid extension: such an item cannot be shown.
 */
function describeFiles(item) {
  const { ownerId, ...visible } = item || {};
  const id = item?.id;
  const ext = normalizeImageExt(item?.ext);
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('Missing item id');
  }
  if (!isValidImageExt(ext)) {
    throw new Error('Missing or invalid item extension');
  }

  return {
    visible: { ...visible, id, ext },
    fileKey: originalObjectKey(ownerId, id, ext),
    thumbnailKey: thumbnailObjectKey(ownerId, id)
  };
}

/** For the website: a copy of the item with `fileKey` and `thumbnailKey` added. */
export function withMediaKeys(item) {
  const { visible, fileKey, thumbnailKey } = describeFiles(item);
  return { ...visible, fileKey, thumbnailKey };
}

/** For the apps: a copy of the item with signed `fileUrl` and `thumbnailUrl` added. */
export async function withSignedMediaLinks(item) {
  const { visible, fileKey, thumbnailKey } = describeFiles(item);
  const expiresIn = getMobileSignedUrlTtlSeconds();
  const [fileUrl, thumbnailUrl] = await Promise.all([
    signDownloadUrl(fileKey, expiresIn),
    signDownloadUrl(thumbnailKey, expiresIn)
  ]);

  return { ...visible, fileUrl, thumbnailUrl };
}
