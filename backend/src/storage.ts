import { S3Client, HeadBucketCommand, PutObjectCommand, CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand, DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Env } from "./types";

const BUCKET = "veloza-media";
const MAX_MEDIA_BYTES = 1024 * 1024 * 1024; // 1 GiB provider media limit
const MAX_ADMIN_UPLOAD_BYTES = 100 * 1024 * 1024; // Keep dashboard uploads capped at 100 MiB.
const s3For = (env: Env) => {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) throw new Error("R2_SECRETS_MISSING");
  return new S3Client({
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    region: "auto",
    forcePathStyle: true,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY }
  });
};

export async function checkStorage(env: Env) {
  const client = s3For(env);
  await client.send(new HeadBucketCommand({ Bucket: BUCKET }));
  return { configured: true, bucket: BUCKET, endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, region: "auto", private: true, provider: "Cloudflare R2" };
}

export async function storeProviderMedia(env: Env, sourceUrl: string, jobId: string, mimeType: string, requestHeaders: Record<string,string> = {}) {
  const client = s3For(env);
  const upstream = await fetch(sourceUrl, { method: "GET", headers: requestHeaders, redirect: "manual", signal: AbortSignal.timeout(10 * 60 * 1000) });
  if (!upstream.ok || !upstream.body) throw new Error("MEDIA_SOURCE_UNAVAILABLE");
  const headerLength = upstream.headers.get("content-length");
  const declaredLength = headerLength === null ? null : Number(headerLength);
  if (headerLength !== null && (!Number.isSafeInteger(declaredLength) || declaredLength! <= 0 || declaredLength! > MAX_MEDIA_BYTES)) {
    await upstream.body.cancel();
    throw new Error("MEDIA_SIZE_UNSUPPORTED");
  }
  const responseType = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const actualType = (!responseType || responseType === "application/octet-stream") ? (mimeType || responseType || "application/octet-stream") : responseType;
  if (!(actualType.startsWith("video/") || actualType.startsWith("audio/") || actualType === "application/octet-stream")) {
    await upstream.body.cancel();
    throw new Error("MEDIA_TYPE_NOT_ALLOWED");
  }
  const extension = actualType === "video/mp4" ? "mp4" : actualType === "audio/mp4" ? "m4a" : actualType === "audio/mpeg" ? "mp3" : actualType === "video/webm" ? "webm" : "bin";
  const key = `temporary/${new Date().toISOString().slice(0,10)}/${jobId}.${extension}`;
  const partSize = 8 * 1024 * 1024;
  let uploadId: string | undefined;
  const completedParts: Array<{ ETag: string; PartNumber: number }> = [];
  const buffered: Uint8Array[] = [];
  let bufferedBytes = 0;
  let totalBytes = 0;
  const takeBuffered = (length: number) => {
    const output = new Uint8Array(length);
    let offset = 0;
    while (offset < length) {
      const first = buffered[0];
      const take = Math.min(first.byteLength, length - offset);
      output.set(first.subarray(0, take), offset);
      offset += take;
      bufferedBytes -= take;
      if (take === first.byteLength) buffered.shift();
      else buffered[0] = first.subarray(take);
    }
    return output;
  };
  try {
    const created = await client.send(new CreateMultipartUploadCommand({
      Bucket: BUCKET, Key: key, ContentType: actualType, CacheControl: "private, max-age=0, no-store",
      Metadata: { "veloza-job-id": jobId, "expires-at": new Date(Date.now() + 30 * 60 * 1000).toISOString() }
    }));
    uploadId = created.UploadId;
    if (!uploadId) throw new Error("STORAGE_MULTIPART_INIT_FAILED");
    const reader = upstream.body.getReader();
    const uploadPart = async (bytes: Uint8Array) => {
      const partNumber = completedParts.length + 1;
      const result = await client.send(new UploadPartCommand({
        Bucket: BUCKET, Key: key, UploadId: uploadId!, PartNumber: partNumber,
        Body: bytes, ContentLength: bytes.byteLength
      }));
      if (!result.ETag) throw new Error("STORAGE_MULTIPART_PART_FAILED");
      completedParts.push({ ETag: result.ETag, PartNumber: partNumber });
    };
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value?.byteLength) continue;
        let offset = 0;
        while (offset < value.byteLength) {
          const remainingAllowance = MAX_MEDIA_BYTES - totalBytes;
          if (remainingAllowance <= 0) throw new Error("MEDIA_SIZE_UNSUPPORTED");
          const take = Math.min(value.byteLength - offset, remainingAllowance);
          buffered.push(value.subarray(offset, offset + take));
          bufferedBytes += take;
          totalBytes += take;
          offset += take;
          if (totalBytes > MAX_MEDIA_BYTES) throw new Error("MEDIA_SIZE_UNSUPPORTED");
          if (bufferedBytes >= partSize) await uploadPart(takeBuffered(partSize));
        }
        if (value.byteLength > MAX_MEDIA_BYTES - (totalBytes - value.byteLength)) throw new Error("MEDIA_SIZE_UNSUPPORTED");
      }
    } finally {
      reader.releaseLock();
    }
    if (totalBytes <= 0) throw new Error("MEDIA_SIZE_UNKNOWN");
    if (declaredLength !== null && declaredLength !== totalBytes) throw new Error("MEDIA_SIZE_MISMATCH");
    if (bufferedBytes > 0) await uploadPart(takeBuffered(bufferedBytes));
    await client.send(new CompleteMultipartUploadCommand({
      Bucket: BUCKET, Key: key, UploadId: uploadId,
      MultipartUpload: { Parts: completedParts }
    }));
    const expiresIn = 600;
    const downloadUrl = await getSignedUrl(client, new GetObjectCommand({
      Bucket: BUCKET, Key: key, ResponseContentType: actualType
    }), { expiresIn });
    return { key, downloadUrl, expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(), contentType: actualType, size: totalBytes };
  } catch (error) {
    try { await upstream.body.cancel(); } catch {}
    if (uploadId) {
      try { await client.send(new AbortMultipartUploadCommand({ Bucket: BUCKET, Key: key, UploadId: uploadId })); } catch {}
    }
    throw error;
  }
}

export async function uploadAdminFile(env: Env, file: File) {
  if (!file || file.size <= 0 || file.size > MAX_ADMIN_UPLOAD_BYTES) throw new Error("UPLOAD_SIZE_UNSUPPORTED");
  const contentType = (file.type || "application/octet-stream").split(";")[0].trim().toLowerCase();
  if (!(contentType.startsWith("video/") || contentType.startsWith("audio/") || contentType === "application/octet-stream")) {
    throw new Error("UPLOAD_TYPE_NOT_ALLOWED");
  }
  const originalExt = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "";
  const extension = originalExt || (contentType === "video/mp4" ? "mp4" : contentType === "audio/mpeg" ? "mp3" : "bin");
  const key = `temporary/admin/${new Date().toISOString().slice(0,10)}/${crypto.randomUUID()}.${extension}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  await s3For(env).send(new PutObjectCommand({
    Bucket: BUCKET, Key: key, Body: bytes, ContentLength: bytes.byteLength,
    ContentType: contentType, CacheControl: "private, max-age=0, no-store"
  }));
  return { ok: true, key, size: bytes.byteLength, contentType };
}

export async function deleteStoredObject(env: Env, key: string) {
  if (!key.startsWith("temporary/") || key.includes("..")) return;
  await s3For(env).send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}

export async function listTemporaryObjects(env: Env, limit = 50) {
  const client = s3For(env);
  const result = await client.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: "temporary/", MaxKeys: Math.min(100, Math.max(1, limit)) }));
  return (result.Contents || []).map(item => ({key:item.Key||"",size:item.Size||0,lastModified:item.LastModified?.toISOString()||null})).filter(item=>item.key.startsWith("temporary/")&&!item.key.includes(".."));
}

export async function getStorageSummary(env:Env){
 const client=s3For(env);let token:string|undefined,totalBytes=0,objectCount=0,lastModified:string|null=null,pages=0;
 do{const page=await client.send(new ListObjectsV2Command({Bucket:BUCKET,MaxKeys:1000,ContinuationToken:token}));pages++;for(const item of page.Contents||[]){totalBytes+=Number(item.Size||0);objectCount++;const stamp=item.LastModified?.toISOString()||null;if(stamp&&(!lastModified||stamp>lastModified))lastModified=stamp;}token=page.IsTruncated?page.NextContinuationToken:undefined;if(pages>=10000&&token)throw new Error("STORAGE_INVENTORY_PAGE_LIMIT");}while(token);
 return {bucket:BUCKET,endpoint:`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,objectCount,totalBytes,usedBytes:totalBytes,usedMB:Number((totalBytes/1048576).toFixed(3)),usedGB:Number((totalBytes/1073741824).toFixed(6)),lastModified,complete:true,pages,capacityBytes:null,freeBytes:null,usagePercent:null,capacityNote:"The bucket provider does not expose a fixed capacity quota through this S3 listing API; used bytes are calculated from every listed object. Free capacity and percentage are not reported rather than guessed."};
}

export async function createAdminDownloadUrl(env: Env, key: string) {
  if (!key.startsWith("temporary/") || key.includes("..") || key.length > 512) throw new Error("INVALID_STORAGE_KEY");
  const client = s3For(env);
  return getSignedUrl(client, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: 300 });
}
