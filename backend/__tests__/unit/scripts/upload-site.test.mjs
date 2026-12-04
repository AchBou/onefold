import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mockClient } from 'aws-sdk-client-mock';
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { DeleteObjectsCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { uploadSite } from '../../../scripts/lib/upload-site.mjs';

const s3 = mockClient(S3Client);
const cloudfront = mockClient(CloudFrontClient);
let buildDir;

describe('uploadSite', () => {
  beforeEach(async () => {
    s3.reset();
    cloudfront.reset();
    s3.on(PutObjectCommand).resolves({});
    s3.on(DeleteObjectsCommand).resolves({});
    cloudfront.on(CreateInvalidationCommand).resolves({});

    buildDir = await mkdtemp(path.join(tmpdir(), 'site-'));
    await mkdir(path.join(buildDir, '_app', 'immutable'), { recursive: true });
    await writeFile(path.join(buildDir, 'index.html'), '<html></html>');
    await writeFile(path.join(buildDir, '_app', 'immutable', 'start.abc.js'), 'export {}');
  });

  afterEach(() => rm(buildDir, { recursive: true, force: true }));

  it('uploads every file with its type, removes old ones, and refreshes CloudFront', async () => {
    s3.on(ListObjectsV2Command).resolves({ Contents: [{ Key: 'index.html' }, { Key: '_app/immutable/old.js' }] });

    const result = await uploadSite({ buildDir, bucket: 'site', distributionId: 'DIST', region: 'us-west-2' });

    const puts = Object.fromEntries(s3.commandCalls(PutObjectCommand).map((call) => [call.args[0].input.Key, call.args[0].input]));
    expect(puts['index.html']).toMatchObject({ Bucket: 'site', ContentType: 'text/html; charset=utf-8', CacheControl: 'no-cache' });
    expect(puts['_app/immutable/start.abc.js']).toMatchObject({
      ContentType: 'text/javascript; charset=utf-8',
      CacheControl: 'public, max-age=31536000, immutable'
    });

    expect(s3.commandCalls(DeleteObjectsCommand)[0].args[0].input.Delete.Objects).toEqual([{ Key: '_app/immutable/old.js' }]);
    expect(cloudfront.commandCalls(CreateInvalidationCommand)[0].args[0].input).toMatchObject({
      DistributionId: 'DIST',
      InvalidationBatch: { Paths: { Quantity: 1, Items: ['/*'] } }
    });
    expect(result).toEqual({ uploaded: 2, removed: 1 });
  });
});
