# VELOZA Backend

Cloudflare Worker download engine for the existing Android app. Backend-only integration; Android is not part of this project change.

## Live provider routing

TikTok is handled by two direct API adapters:

1. **Boxland** is the primary provider. The Worker calls `GET https://boxland.app/api/v1/video/info?url=<TikTok URL>` with the `X-API-Key` header and converts its real `formats[].download_url` entries into selectable options.
2. **TikUltra** is the fallback provider. If Boxland is not configured or its request/response fails, the Worker calls `GET https://api.tikultra.com/v1/video/no-watermark?url=<TikTok URL>` with `x-api-key` and uses the returned `download_url` (or `play_url_no_watermark`).

The API keys are read only from Cloudflare Worker Secrets:
- `BOXLAND_API_KEY`
- `TIKULTRA_API_KEY`

Never commit provider keys, put them in D1, or send them to Android. Configure the two secrets in the Cloudflare Worker settings when ready. The dashboard reports only whether each secret exists; it never reveals values.

YouTube is intentionally deferred and returns an unsupported/not-configured result. No provider website URL registration, SSSTik website flow, generic provider endpoint, scraping, or CAPTCHA automation is used.

## Download flow

- `GET /health` — Worker health and mode.
- `GET /v1/providers` — TikTok provider readiness and YouTube deferred status.
- `POST /v1/jobs` — JSON `{"url":"https://www.tiktok.com/...","source":"tiktok"}`; calls the primary provider and then fallback when needed.
- `GET /v1/jobs/:id` — job status and real format options.
- `POST /v1/jobs/:id/select` — JSON `{"optionId":"..." }`; validates the selected option and produces a short-lived download URL.
- `POST /v1/jobs/:id/cancel` — cancel a pending or awaiting-selection job.
- Job records expire after 30 minutes. Provider download URLs are short-lived and are never accepted from public Android input.

When Filebase secrets are present, selected media is copied to the private `veloza-media` bucket and a signed 10-minute download URL is returned. If Filebase credentials are absent, the Worker returns the provider's validated HTTPS URL with a short application expiry. Filebase keys remain Worker Secrets only.

## Other server configuration

- `ADMIN_PASSWORD`: initial dashboard bootstrap password.
- `TOKEN_SECRET`: independent HMAC signing secret, at least 32 characters.
- `FILEBASE_ACCESS_KEY` and `FILEBASE_SECRET_KEY`: private Filebase storage credentials.
- `GEMINI_API_KEY`: existing Gemini assistant configuration.
- `DELIVERY_HOST_ALLOWLIST`: optional additional exact media hostnames; built-in validation permits Boxland and known TikTok CDN suffixes.

## Test and live behavior

The deployed configuration uses `TEST_MODE=false`. No sample media is returned and no fake download is represented as a TikTok result. If both TikTok secrets are absent, job creation fails closed with `TIKTOK_PROVIDER_SECRETS_NOT_CONFIGURED`. Once one or both secrets are configured, the real API adapters are used. A provider's free-plan quota and availability remain subject to that provider's own account limits.

## Deployment

Deploy from `backend/` with Wrangler. Apply the database schema/migrations before deployment. For an existing database that previously used provider website URLs, apply `migrations/0006_remove_legacy_provider_url_fields.sql` to remove obsolete URL configuration columns, then `migrations/0007_download_engine_records.sql` to create provider-attempt, job-error, and download-lifecycle records. Never edit the Android app or its `main` branch for backend deployment.

## Authorization

Only process public TikTok content that you own or have permission to save. Private posts, unavailable posts, or provider-rejected URLs will return an explicit error; the Worker does not bypass access controls.
