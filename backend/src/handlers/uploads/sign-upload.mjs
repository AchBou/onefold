import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Access } from '../../auth/access.mjs';
import { getBucketName, getBucketRegion } from '../../config/env.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { getRequestPath, parseJsonBody } from '../../http/request.mjs';
import { badRequest, jsonResponse } from '../../http/responses.mjs';
import {
  getMimeTypeForImageExt,
  isValidContentLength,
  isValidImageExt,
  isValidImageId,
  normalizeImageExt,
  ORIGINAL_UPLOAD_MAX_BYTES,
  THUMBNAIL_UPLOAD_MAX_BYTES
} from '../../items/media-rules.mjs';
import { originalObjectKey, thumbnailObjectKey } from '../../items/storage.mjs';

const s3Client = new S3Client({ region: getBucketRegion() });
const UPLOAD_URL_TTL_SECONDS = 15 * 60;

/** The id is the file's SHA-256 in hex; S3 wants the same digest in base64. */
export function sha256HexToBase64(hex) {
  return Buffer.from(hex, 'hex').toString('base64');
}

/**
 * POST /api/uploads/sign with { path, id, ext, contentType, sizeBytes }
 *
 * Gives an app a signed URL to upload one file straight to S3. The app never holds AWS
 * credentials. `path` is "files" for the original or "thumbnails" for the thumbnail.
 *
 * Answers { uploadUrl, key, headers }. The app must send exactly those headers with its
 * PUT, because they are part of the signature.
 *
 * Originals are named after their SHA-256, so the URL also requires a checksum header:
 * S3 refuses any body that does not hash to the id. That is what makes "the vault has
 * this file" trustworthy enough to delete local copies.
 */
export const signUploadHandler = defineRoute({
  name: 'signUpload',
  method: 'POST',
  access: Access.UPLOADER,
  failureMessage: 'Failed to create upload URL',
  async handle({ event, caller }) {
    const body = parseJsonBody(event);
    if (!body) {
      return badRequest('Invalid JSON body', event);
    }

    const { path, id, ext, contentType, sizeBytes } = body;

    // --- Check the request ------------------------------------------------------------
    if (path !== 'files' && path !== 'thumbnails') {
      return badRequest('Invalid upload path', event);
    }
    if (!isValidImageId(id)) {
      return badRequest('Invalid image id', event);
    }
    if (!isValidImageExt(ext)) {
      return badRequest('Invalid image extension', event);
    }

    const isThumbnail = path === 'thumbnails';
    const maxBytes = isThumbnail ? THUMBNAIL_UPLOAD_MAX_BYTES : ORIGINAL_UPLOAD_MAX_BYTES;
    if (!isValidContentLength(sizeBytes, maxBytes)) {
      return badRequest(`Invalid upload size; max is ${maxBytes} bytes`, event);
    }
    if (typeof contentType !== 'string') {
      return badRequest('Invalid content type', event);
    }

    const normalizedExt = normalizeImageExt(ext);
    const expectedContentType = isThumbnail ? 'image/jpeg' : getMimeTypeForImageExt(normalizedExt);
    if (contentType !== expectedContentType) {
      return badRequest('Content type does not match upload extension', event);
    }

    // --- Build the signed URL ----------------------------------------------------------
    const key = isThumbnail
      ? thumbnailObjectKey(caller.ownerId, id)
      : originalObjectKey(caller.ownerId, id, normalizedExt);
    const commandInput = {
      Bucket: getBucketName(),
      Key: key,
      ContentLength: sizeBytes,
      ContentType: expectedContentType
    };
    const headers = { 'Content-Type': expectedContentType };

    // Thumbnails are derived images, so they cannot be checked against the id.
    if (!isThumbnail) {
      const checksum = sha256HexToBase64(id);
      commandInput.ChecksumSHA256 = checksum;
      headers['x-amz-checksum-sha256'] = checksum;
    }

    const uploadUrl = await getSignedUrl(s3Client, new PutObjectCommand(commandInput), {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
      // Keep the checksum as a signed header (not a query parameter), so the app must send
      // it and S3 checks the body against it.
      unhoistableHeaders: new Set(['x-amz-checksum-sha256'])
    });

    console.info('signUpload succeeded', {
      path: getRequestPath(event),
      uploadPath: path,
      id,
      ext: normalizedExt,
      sizeBytes
    });
    return jsonResponse(200, { uploadUrl, key, headers }, event);
  }
});
