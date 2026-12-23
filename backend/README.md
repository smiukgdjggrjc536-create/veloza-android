# VELOZA Backend

Cloudflare Worker API, D1 job metadata, provider routing and an administrator dashboard.

## Current development mode

The repository is configured with `TEST_MODE=true`. In this mode TikTok and YouTube URL formats are accepted and the complete job flow is exercised through a built-in deterministic test adapter. It returns clearly labelled TEST SAMPLE options and a sample media URL configured through the `TEST_MEDIA_URL` Worker variable. The URL is never inferred or silently replaced with a built-in external sample; if it is missing, test selection fails with `TEST_MEDIA_URL_NOT_CONFIGURED`. The sample file is not represented as media from the submitted social URL. No provider authorization configuration is required to run these tests.

## Administrator access

Set the initial `ADMIN_PASSWORD` as a Cloudflare Worker secret before deployment. The first successful admin login stores a PBKDF2 password hash and unique salt in D1; the plaintext password is not stored. After that, use **Change administrator password** in the dashboard. New passwords must be 12–256 characters. The original `ADMIN_PASSWORD` secret is only the bootstrap credential and is ignored once a D1 admin credential exists. Keep `TOKEN_SECRET` separate and at least 32 characters; it signs short-lived session tokens and is not the login password.

For an existing D1 database, apply migrations `0002_admin_credentials.sql` and `0003_admin_login_rate_limit.sql` before deploying this version. For a new database, `schema.sql` includes both admin tables. Admin login failures are rate-limited per Cloudflare client IP using a keyed hash (five failures in a 15-minute window trigger a 15-minute lockout).

## API

- `GET /health` — service health and mode.
- `GET /v1/providers` — source capabilities.
- `POST /v1/jobs` — JSON `{"url":"https://...","source":"tiktok|youtube"}`.
- `GET /v1/jobs/:id` — job status and options.
- `POST /v1/jobs/:id/cancel` — cancel a pending or awaiting-selection job.
- `POST /v1/jobs/:id/select` — JSON `{"optionId":"test-1080-mp4"}`.
- `POST /admin/login` — JSON `{"password":"..." }`.
- `GET /admin/config` — admin configuration.
- `POST /admin/password` — authenticated JSON `{"currentPassword":"...","newPassword":"..." }`.
- `PUT /admin/providers/:source` — update launch-stage provider notes.

## Provider contract for live mode

The Worker POSTs `{"url","jobId"}` to the configured HTTPS endpoint. The provider responds with `{"status":"ready","options":[{"id","label","mimeType","estimatedBytes"}],"providerJobId":"..." }`. Selection is POSTed to `<endpoint>/select` with `{"providerJobId","optionId","jobId"}`; the provider must return a short-lived HTTPS delivery URL for media it is authorized to provide.

Live provider endpoints must be HTTPS and their hostnames must be listed in the `PROVIDER_HOST_ALLOWLIST` Worker secret. Returned media delivery URLs must also be HTTPS and use a hostname listed in the `DELIVERY_HOST_ALLOWLIST` Worker secret. Public Android requests cannot supply provider endpoints. Job records expire after 30 minutes; expired jobs are marked failed with `JOB_EXPIRED` and cannot be selected.

## Storage status

The Worker currently uses Cloudflare D1 for job and administrator metadata. No R2 bucket is required or bound. Filebase object-storage credentials and upload/download routes have not yet been integrated; do not add Filebase credentials until the storage adapter and access-control design are implemented. This avoids exposing private bucket access through public endpoints.

## Deploy prerequisites

1. Create the Cloudflare D1 database and confirm its ID in `wrangler.toml`.
2. Set Worker secrets `ADMIN_PASSWORD` and `TOKEN_SECRET` (at least 32 characters); set `TEST_MEDIA_URL` as a Worker variable when using test mode.
3. Apply schema: `wrangler d1 execute veloza-db --file=./schema.sql` (new DB), or apply the migrations for an existing DB.
4. Deploy from this directory with `wrangler deploy`.

Never commit credentials or tokens. The Android app's `main` branch is not modified by this backend work.


## SSSTik integration boundary

`https://ssstik.io/` is currently treated as an external website, not as a supported backend API. Its public page documents a browser form workflow, but no supported public API contract was found. VELOZA does not automate undocumented form posts, CAPTCHA tokens, or browser challenge headers. Built-in TEST MODE remains the end-to-end backend test until SSSTik provides an authorized API or explicitly permitted integration method. Only download content you own or have permission to save.
