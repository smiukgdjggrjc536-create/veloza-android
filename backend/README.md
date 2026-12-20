# VELOZA Cloud Backend (Prototype)

This directory contains the first backend scaffold for the VELOZA Android app.

## Architecture
- Cloudflare Worker: API gateway, source routing, job state, admin settings.
- Cloudflare D1: provider configuration and job metadata.
- Cloudflare R2: temporary object storage for media that VELOZA is authorized to process and distribute.
- Android DownloadManager: downloads directly from a short-lived signed delivery URL; the Worker must not proxy multi-GB media bytes.

## Important provider boundary
Provider URLs configured in the dashboard must be **official/authorized API endpoints** controlled by VELOZA or a provider that has explicitly authorized this integration. The backend does not scrape arbitrary web pages, bypass anti-bot controls, remove ads from third-party pages, or evade platform restrictions. A website URL alone is not an API integration. Each provider must implement the JSON contract documented below.

TikTok and YouTube adapters are deliberately disabled until a permitted API/provider and rights basis are configured. YouTube downloads are limited to content and workflows for which VELOZA has explicit authorization (for example, creator-owned exports). Do not represent a generic YouTube URL as downloadable.

## API
- `GET /health`
- `GET /v1/providers` (public capabilities only)
- `POST /v1/jobs` with `{ "url": "...", "source": "tiktok|youtube" }`
- `GET /v1/jobs/:id`
- `POST /v1/jobs/:id/select` with `{ "optionId": "..." }`
- `POST /admin/login` with `{ "password": "..." }`
- `GET /admin/config` (Bearer admin token)
- `PUT /admin/providers/:source` (Bearer admin token; API endpoint, display name, enabled, authorization note)

Provider API contract:
- POST configured endpoint with JSON `{url, jobId}`
- response JSON: `{status:"ready", options:[{id,label,mimeType,estimatedBytes}], providerJobId?}`
- selection call (if supported) POST endpoint + `/select` with `{providerJobId, optionId}`
- provider returns a **short-lived HTTPS direct file URL** or a storage object key for an authorized file.
The scaffold rejects non-HTTPS endpoints and restricts endpoint hosts to an explicit allowlist configured in Worker secrets. Never accept a provider endpoint from the public Android request.

## Admin landing page
The static dashboard at `backend/public/index.html` lets an administrator change provider API endpoints and enable/disable adapters. It is not a general-purpose web-page scraper. Keep it behind a strong admin password; use Cloudflare Access for production.

## Multi-account / scaling
Cloudflare accounts do not automatically combine quotas. Multiple accounts are not a free unlimited pool and do not transparently share Worker bindings. Start with one account, monitor usage, and scale by deploying separate Worker + R2 storage targets with explicit routing and billing/terms review. Never rotate accounts to evade quotas or abuse controls.

## Deploy
1. Create a Cloudflare account and R2 bucket; enable D1.
2. Install Wrangler locally or use GitHub Actions with Cloudflare API token stored as a GitHub Secret.
3. Create D1 database and set `database_id` in `wrangler.toml`.
4. Set Worker secrets: `ADMIN_PASSWORD`, `TOKEN_SECRET`, `PROVIDER_HOST_ALLOWLIST` (comma-separated hosts).
5. Run `wrangler d1 execute veloza-db --file=./schema.sql`.
6. Deploy with `wrangler deploy`.
7. Configure custom domain and Cloudflare Access before exposing admin controls.

No secrets belong in GitHub or the Android APK.
