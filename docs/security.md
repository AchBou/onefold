# Security Notes

## API

- Everything sits behind one passphrase. The web gets CloudFront signed cookies from `POST /auth/session`; the mobile app gets a 1-hour bearer token from `POST /auth/mobile/session`. Only an scrypt hash of the passphrase is stored.
- Wrong passphrases are counted per address and globally. One address that reaches `LoginIpFailuresPerHour` (default 10) in an hour pauses for an hour on its own; all addresses together reaching `LoginGlobalFailuresPerHour` (default 100) pause every login for an hour. Website visitors are identified by CloudFront's `CloudFront-Viewer-Address`, trusted only alongside the origin secret; addresses are stored hashed. `npm run unlock-logins` clears every lock.
- Web read routes only answer requests that carry CloudFront's origin secret header, so the raw `execute-api` URL is useless on its own.
- Each desktop PC pairs once with the passphrase (`POST /auth/devices`) and gets its own random token. Only its SHA-256 is stored (Devices table), and any paired PC can remove another from the Devices panel, which signs it out at once. Upload routes (sign upload, register, integrity) accept a paired device or a phone session; tags, delete, restore and device management need a paired device. The access rules are one table in `backend/src/auth/access.mjs`. No app ships a key.
- Every secret lives in one Secrets Manager secret that the Lambdas read at runtime (cached for a minute), so none appear in the Lambda console and rotating one needs no deploy. CloudFront's copy of the origin secret is the exception: it is resolved at deploy time.
- Clients upload only through backend-issued presigned URLs, never with AWS credentials. Originals carry a SHA-256 checksum header, so S3 rejects content that does not match its id.
- API Gateway CORS origins are controlled by the `AllowedCorsOrigins` SAM parameter.
- Local development currently needs both `http://localhost:5173` for the Svelte frontend and `http://localhost:1420` for Tauri dev.
- Browser uploads to presigned S3 URLs also require S3 bucket CORS on the configured upload bucket.
- Handlers validate image IDs as 64-character hex strings, extensions against supported media formats, MIME type against extension, and upload byte length before issuing presigned S3 URLs.
- The shared desktop/mobile upload contract is documented in `docs/upload-contract.md`.

## Desktop Binary Dependencies

On Windows, the desktop app bundles `src-tauri/binaries/ffmpeg.exe` so WebM thumbnails can be generated natively without requiring users to install ffmpeg. On non-Windows, the desktop app falls back to `ffmpeg` from `PATH`.

Security and distribution notes:

- Treat the bundled ffmpeg binary as a third-party executable dependency.
- Replace it only from a trusted ffmpeg distribution source.
- Rebuild the Tauri app after replacement to verify the binary is packaged into the installer.
- The currently bundled ffmpeg build is GPL-enabled; distribution must account for ffmpeg's license obligations.

## S3

The stack creates and owns both buckets (`template.yaml`):

- **Upload bucket** (originals and thumbnails under `u/<ownerId>/`): public access blocked, objects owned by the bucket owner, encrypted at rest, versioned with old versions kept 30 days (the Deleted view restores from them), kept when the stack is deleted. Its policy denies any request not made over HTTPS and lets only this stack's CloudFront distribution read `u/*`.
- **Website bucket**: public access blocked; only the distribution reads it.

Upload CORS is limited to `http://localhost:1420` and `http://localhost:5173`, for trying the apps in a browser during development. The desktop and phone apps send requests natively, so they need no CORS entry; do not add `*`.

The stack defines three Lambda roles (see `template.yaml`):

- `AuthFunction`: reads the app secret and the CloudFront private key; read/write on the login-attempts table.
- `ReadFunction`: reads the app secret and the metadata table; `s3:GetObject` on `u/*` to presign app media URLs.
- `WriteFunction`: reads the app secret; read/write on the metadata table (register and delete); `s3:PutObject` and `s3:GetObject` on `u/*`, plus `s3:ListBucket` so a missing object reads as 404.

For reference, signing uploads alone needs only:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:PutObject"
      ],
      "Resource": [
        "arn:aws:s3:::your-upload-bucket-name/u/*"
      ]
    }
  ]
}
```

Do not grant broad `s3:*` or bucket-wide object access to backend roles.

Bucket-side checklist:

- Keep direct public writes disabled; clients upload only through backend-issued presigned URLs.
- Keep direct public reads disabled unless intentionally serving outside CloudFront.
- Keep upload CORS limited to known browser origins and `content-type`.
- Keep Lambda S3 access limited to the owner folders, `u/*`. Owner ids are checked (`requireOwnerId`) before they go into any key, so a bad value cannot build a path outside its folder.
- Device lists and device removal only reach the caller's own owner.
- Preserve CloudFront read access through the existing distribution policy mechanism.
