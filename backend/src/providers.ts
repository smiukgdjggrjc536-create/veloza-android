import type { Env, ProviderOption, Source } from "./types";
import { isTestMode, validDeliveryUrl } from "./security";
import { storeProviderMedia } from "./storage";

type ResolvedLink = { id: string; url: string; mimeType: string };
type ProviderResolution = {
  provider: "boxland" | "tikultra";
  links: ResolvedLink[];
};

const timeout = (ms: number) => AbortSignal.timeout(ms);
async function recordAttempt(env: Env, jobId: string, provider: string, started: number, outcome: "success" | "failure", errorCode: string | null = null) {
  if (!env.DB) return;
  try { await env.DB.prepare("INSERT INTO provider_attempts(id,job_id,provider,outcome,error_code,started_at,finished_at,duration_ms) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),jobId,provider,outcome,errorCode,new Date(started).toISOString(),new Date().toISOString(),Math.max(0,Date.now()-started)).run(); } catch { /* provider result must not fail because telemetry is unavailable */ }
}
const safeUrl = (value: unknown, env: Env): value is string =>
  typeof value === "string" && value.length <= 4096 && validDeliveryUrl(value, env);

async function boxlandResolve(env: Env, inputUrl: string): Promise<{ options: ProviderOption[]; state: ProviderResolution }> {
  if (!env.BOXLAND_API_KEY) throw new Error("BOXLAND_NOT_CONFIGURED");
  const endpoint = new URL("https://boxland.app/api/v1/video/info");
  endpoint.searchParams.set("url", inputUrl);
  const response = await fetch(endpoint, {
    method: "GET", redirect: "manual", signal: timeout(25000),
    headers: { "X-API-Key": env.BOXLAND_API_KEY, accept: "application/json" }
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(response.status === 429 ? "BOXLAND_RATE_LIMITED" : response.status === 401 ? "BOXLAND_INVALID_API_KEY" : "BOXLAND_REQUEST_FAILED");
  if (data?.type === "photos") throw new Error("TIKTOK_PHOTO_POST_NOT_SUPPORTED_YET");
  if (!Array.isArray(data?.formats)) throw new Error("BOXLAND_INVALID_RESPONSE");
  const links: ResolvedLink[] = [];
  const options: ProviderOption[] = [];
  for (const [index, item] of data.formats.slice(0, 20).entries()) {
    const url = item?.download_url;
    if (!safeUrl(url, env)) continue;
    const ext = typeof item.ext === "string" ? item.ext.toLowerCase() : "mp4";
    const kind = item.kind === "audio" ? "audio" : "video";
    const mimeType = kind === "audio" ? (ext === "mp3" ? "audio/mpeg" : "audio/mp4") : (ext === "webm" ? "video/webm" : "video/mp4");
    const id = "boxland-" + (typeof item.id === "string" ? item.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60) : index);
    const label = [typeof item.label === "string" ? item.label.slice(0, 80) : "Download", ext.toUpperCase()].join(" · ");
    links.push({ id, url, mimeType });
    options.push({ id, label, mimeType, estimatedBytes: Number.isSafeInteger(item.size) && item.size >= 0 ? item.size : null });
  }
  if (!options.length) throw new Error("BOXLAND_NO_VALID_FORMATS");
  return { options, state: { provider: "boxland", links } };
}

async function tikultraResolve(env: Env, inputUrl: string): Promise<{ options: ProviderOption[]; state: ProviderResolution }> {
  if (!env.TIKULTRA_API_KEY) throw new Error("TIKULTRA_NOT_CONFIGURED");
  const endpoint = new URL("https://api.tikultra.com/v1/video/no-watermark");
  endpoint.searchParams.set("url", inputUrl);
  const response = await fetch(endpoint, {
    method: "GET", redirect: "manual", signal: timeout(25000),
    headers: { "x-api-key": env.TIKULTRA_API_KEY, accept: "application/json", "X-Compliance-Mode": "strict-logged-off" }
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(response.status === 429 ? "TIKULTRA_RATE_LIMITED" : response.status === 401 ? "TIKULTRA_INVALID_API_KEY" : response.status === 404 ? "TIKTOK_VIDEO_NOT_FOUND" : "TIKULTRA_REQUEST_FAILED");
  const url = safeUrl(data?.download_url, env) ? data.download_url : safeUrl(data?.play_url_no_watermark, env) ? data.play_url_no_watermark : null;
  if (!url) throw new Error("TIKULTRA_NO_VALID_MEDIA_URL");
  const option: ProviderOption = { id: "tikultra-no-watermark", label: "No watermark · MP4", mimeType: "video/mp4", estimatedBytes: null };
  return { options: [option], state: { provider: "tikultra", links: [{ id: option.id, url, mimeType: option.mimeType }] } };
}

export async function resolveJob(env: Env, source: Source, inputUrl: string, _jobId: string) {
  // Test mode is intentionally fail-closed: never pretend sample media came from a real TikTok URL.
  if (isTestMode(env)) throw new Error("LIVE_PROVIDER_MODE_REQUIRED");
  if (source !== "tiktok") return null;

  const failures: string[] = [];
  if (env.BOXLAND_API_KEY) {
    const started = Date.now();
    try {
      const resolved = await boxlandResolve(env, inputUrl);
      await recordAttempt(env, _jobId, "boxland", started, "success");
      return { status: "ready", providerJobId: JSON.stringify(resolved.state), options: resolved.options, testMode: false };
    } catch (error) {
      const code = error instanceof Error ? error.message : "BOXLAND_FAILED";
      await recordAttempt(env, _jobId, "boxland", started, "failure", code);
      failures.push(code);
    }
  }
  if (env.TIKULTRA_API_KEY) {
    const started = Date.now();
    try {
      const resolved = await tikultraResolve(env, inputUrl);
      await recordAttempt(env, _jobId, "tikultra", started, "success");
      return { status: "ready", providerJobId: JSON.stringify(resolved.state), options: resolved.options, testMode: false };
    } catch (error) {
      const code = error instanceof Error ? error.message : "TIKULTRA_FAILED";
      await recordAttempt(env, _jobId, "tikultra", started, "failure", code);
      failures.push(code);
    }
  }
  if (!env.BOXLAND_API_KEY && !env.TIKULTRA_API_KEY) throw new Error("TIKTOK_PROVIDER_SECRETS_NOT_CONFIGURED");
  throw new Error(failures[failures.length - 1] || "TIKTOK_PROVIDERS_UNAVAILABLE");
}

export async function selectOption(env: Env, _source: Source, job: any, optionId: string) {
  let state: ProviderResolution;
  try { state = JSON.parse(String(job.provider_job_id || "")) as ProviderResolution; }
  catch { throw new Error("PROVIDER_JOB_STATE_INVALID"); }
  if (!state || !["boxland", "tikultra"].includes(state.provider) || !Array.isArray(state.links)) throw new Error("PROVIDER_JOB_STATE_INVALID");
  const link = state.links.find(item => item.id === optionId);
  if (!link || !safeUrl(link.url, env)) throw new Error("INVALID_OPTION");
  if (env.FILEBASE_ACCESS_KEY && env.FILEBASE_SECRET_KEY) {
    const stored = await storeProviderMedia(env, link.url, job.id, link.mimeType);
    return { downloadUrl: stored.downloadUrl, expiresAt: stored.expiresAt, testMode: false, objectKey: stored.key, provider: state.provider };
  }
  return { downloadUrl: link.url, expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(), testMode: false, provider: state.provider };
}
