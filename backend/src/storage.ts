import { S3Client, HeadBucketCommand, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Env } from "./types";

const BUCKET = "veloza-media";
const MAX_MEDIA_BYTES = 100 * 1024 * 1024;
const s3For = (env: Env) => {
  if (!env.FILEBASE_ACCESS_KEY || !env.FILEBASE_SECRET_KEY) throw new Error("FILEBASE_SECRETS_MISSING");
  return new S3Client({
    endpoint: "https://s3.filebase.io",
    region: "auto",
    forcePathStyle: true,
    credentials: { accessKeyId: env.FILEBASE_ACCESS_KEY, secretAccessKey: env.FILEBASE_SECRET_KEY }
  });
};

export async function checkFilebase(env: Env) {
  const client = s3For(env);
  await client.send(new HeadBucketCommand({ Bucket: BUCKET }));
  return { configured: true, bucket: BUCKET, endpoint: "https://s3.filebase.io", region: "auto", private: true };
}

export async function storeProviderMedia(env: Env, sourceUrl: string, jobId: string, mimeType: string) {
  const client = s3For(env);
  const upstream = await fetch(sourceUrl, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(30000) });
  if (!upstream.ok || !upstream.body) throw new Error("MEDIA_SOURCE_UNAVAILABLE");
  const length = Number(upstream.headers.get("content-length") || 0);
  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_MEDIA_BYTES) {
    await upstream.body.cancel();
    throw new Error("MEDIA_SIZE_UNSUPPORTED");
  }
  const actualType = (upstream.headers.get("content-type") || mimeType || "").split(";")[0].trim().toLowerCase();
  if (!(actualType.startsWith("video/") || actualType.startsWith("audio/") || actualType === "application/octet-stream")) {
    await upstream.body.cancel();
    throw new Error("MEDIA_TYPE_NOT_ALLOWED");
  }
  const extension = actualType === "video/mp4" ? "mp4" : actualType === "audio/mp4" ? "m4a" : actualType === "video/webm" ? "webm" : "bin";
  const key = `temporary/${new Date().toISOString().slice(0,10)}/${jobId}.${extension}`;
  try {
    await client.send(new PutObjectCommand({
      Bucket: BUCKET, Key: key, Body: upstream.body as any, ContentLength: length,
      ContentType: actualType, CacheControl: "private, max-age=0, no-store",
      Metadata: { "veloza-job-id": jobId, "expires-at": new Date(Date.now() + 30 * 60 * 1000).toISOString() }
    }));
    const expiresIn = 600;
    const downloadUrl = await getSignedUrl(client, new (await import("@aws-sdk/client-s3")).GetObjectCommand({
      Bucket: BUCKET, Key: key, ResponseContentType: actualType
    }), { expiresIn });
    return { key, downloadUrl, expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(), contentType: actualType, size: length };
  } catch (error) {
    try { await upstream.body.cancel(); } catch {}
    throw error;
  }
}

export async function deleteStoredObject(env: Env, key: string) {
  if (!key.startsWith("temporary/") || key.includes("..")) return;
  await s3For(env).send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}
