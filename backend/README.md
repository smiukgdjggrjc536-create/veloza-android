# VELOZA Backend

Cloudflare Worker API, D1 job metadata, provider routing and an administrator dashboard.

## Current development mode

The repository is configured with `TEST_MODE=true`. In this mode TikTok and YouTube URL formats are accepted and the complete job flow is exercised through a built-in deterministic test adapter. It returns clearly labelled TEST SAMPLE options and a public sample MP4 URL; it does not claim that the sample file is the media from the submitted social URL. No provider authorization configuration is required to run these tests.

To switch to live provider routing later, set `TEST_MODE=false`, configure the provider endpoint and host allowlist, and complete the required provider and content-rights checks before enabling a real adapter. Test mode ignores live provider settings.

## API

- `GET /health` — service health and mode.
- `GET /v1/providers` — source capabilities.
- `POST /v1/jobs` — JSON `{"url":"https://...","source":"tiktok|youtube"}`.
- `GET /v1/jobs/:id` — job status and options.
- `POST /v1/jobs/:id/select` — JSON `{"optionId":"test-1080-mp4"}`.
- `POST /admin/login` — JSON `{"password":"..."}`.
- `GET /admin/config` — admin configuration.
- `PUT /admin/providers/:source` — update launch-stage provider notes.

## Provider contract for live mode

The Worker POSTs `{"url","jobId"}` to the configured HTTPS endpoint. The provider responds with `{"status":"ready","options":[{"id","label","mimeType","estimatedBytes"}],"providerJobId":"..."}`. Selection is POSTed to `<endpoint>/select` with `{"providerJobId","optionId","jobId"}`; the provider must return a short-lived HTTPS delivery URL for media it is authorized to provide.

Live provider endpoints must be HTTPS and their hostnames must be listed in the `PROVIDER_HOST_ALLOWLIST` Worker secret. Returned media delivery URLs must also be HTTPS and use a hostname listed in the `DELIVERY_HOST_ALLOWLIST` Worker secret. Public Android requests cannot supply provider endpoints. Job records expire after 30 minutes; expired jobs are marked failed with `JOB_EXPIRED` and cannot be selected. The admin token secret must contain at least 32 characters.

## Deploy prerequisites

1. Create Cloudflare D1 database and R2 bucket.
2. Replace `database_id` in `wrangler.toml`.
3. Set Worker secrets `ADMIN_PASSWORD` and `TOKEN_SECRET` (and `PROVIDER_HOST_ALLOWLIST` for live mode).
4. Apply schema: `wrangler d1 execute veloza-db --file=./schema.sql`.
5. Deploy from this directory with `wrangler deploy`.

Never commit credentials or tokens. The Android app's `main` branch is not modified by this backend work.
