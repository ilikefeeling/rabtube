/**
 * Cloudflare R2 (S3 호환) 서버 전용 어댑터
 *
 * - Egress(전송료) $0, 저장료 $0.015/GB·월
 * - 환경변수(R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME)가
 *   모두 설정된 경우에만 활성화되며, 미설정 시 앱은 기존 Firebase Storage로 자동 폴백합니다.
 */

import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME
  );
}

let cachedClient: S3Client | null = null;

function getR2Client(): S3Client {
  if (cachedClient) return cachedClient;
  const accountId = process.env.R2_ACCOUNT_ID!;
  cachedClient = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  });
  return cachedClient;
}

export async function createR2PresignedUploadUrl(params: {
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSec?: number;
}): Promise<{ uploadUrl: string; key: string }> {
  const client = getR2Client();
  const cmd = new PutObjectCommand({
    Bucket: process.env.R2_BUCKET_NAME!,
    Key: params.key,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
  });
  const uploadUrl = await getSignedUrl(client, cmd, {
    expiresIn: params.expiresInSec ?? 900, // 15분
  });
  return { uploadUrl, key: params.key };
}

export async function createR2PresignedPlayUrl(params: {
  key: string;
  expiresInSec?: number;
}): Promise<{ playUrl: string; expiresInSec: number }> {
  const expiresInSec = params.expiresInSec ?? 900; // 15분 단기 만료 Signed URL
  const client = getR2Client();
  const cmd = new GetObjectCommand({
    Bucket: process.env.R2_BUCKET_NAME!,
    Key: params.key,
  });
  const playUrl = await getSignedUrl(client, cmd, { expiresIn: expiresInSec });
  return { playUrl, expiresInSec };
}

export async function deleteR2Object(key: string): Promise<void> {
  if (!isR2Configured() || !key) return;
  const client = getR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME!,
      Key: key,
    })
  );
}

