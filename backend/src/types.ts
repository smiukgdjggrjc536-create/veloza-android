export type Source = "tiktok" | "youtube";
export type JobStatus = "processing" | "awaiting_selection" | "ready" | "unsupported" | "failed";
export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ASSETS: Fetcher;
  ADMIN_PASSWORD: string;
  TOKEN_SECRET: string;
  PROVIDER_HOST_ALLOWLIST?: string;
  TEST_MODE?: string;
  TEST_MEDIA_URL?: string;
  ENVIRONMENT?: string;
}
export interface ProviderOption { id: string; label: string; mimeType: string; estimatedBytes: number | null; }
export interface ProviderRow { source: Source; display_name: string; endpoint: string | null; enabled: number; authorization_note: string | null; }
