# VELOZA Backend

Cloudflare Worker download backend for the VELOZA Android application.

## Public API contract

- `GET /health` — worker health.
- `GET /v1/providers` — enabled source hosts for Android share-intent routing.
- `POST /v1/jobs` — `{"url":"https://www.tiktok.com/...","source":"tiktok"}`; resolves real options from enabled provider integrations.
- `GET /v1/jobs/:id` — job state and actual options.
- `POST /v1/jobs/:id/select` — `{"optionId":"..."}`; validates the chosen option and returns a short-lived HTTPS delivery URL.
- `POST /v1/jobs/:id/cancel` — cancel a pending job.

If the Worker Secret `VELOZA_APP_API_KEY` is configured, every `/v1/*` request (except `/health`) must include `X-VELOZA-API-KEY`. The Android app stores the value in app-private preferences; a key embedded in a distributed APK is not a true secret and must not be treated as strong client authentication.

## Generic provider registry

Admin users manage provider integrations at `/admin/provider-manager`. The registry is stored in D1 and supports multiple providers, source host matching, priority ordering, enable/disable, edit/delete, live API test and automatic failover.

Each integration stores:
- provider name, source, HTTPS endpoint and GET/POST method;
- request URL placement, parameter name and static JSON parameters;
- optional authentication header and Worker Secret environment-variable reference;
- response paths for options, option ID, label, MIME type, file size and delivery URL;
- accepted source hosts and delivery CDN hosts;
- priority and enabled state.

Secret values are never stored in D1 or returned to the dashboard. Add provider credentials only as Cloudflare Worker Secrets using the exact environment-variable reference configured in the Admin Panel. The registry currently accepts TikTok integrations only. YouTube remains deferred.

The Worker blocks non-HTTPS endpoints, IP-literal endpoints, localhost and local/internal hostnames, redirects, and untrusted delivery hosts. It never accepts a client-supplied delivery URL. Only public content that the user owns or is authorized to save should be processed.

## Storage and automation

Filebase remains configured through:
- bucket: `veloza-media`
- endpoint: `https://s3.filebase.io`
- region: `auto`
- Worker Secrets: `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`

Gemini configuration remains separate in `GEMINI_API_KEY` and optional `GEMINI_MODEL`. Admin tests call the configured Gemini API and Cloudflare Browser binding; no provider is hardcoded into the generic registry.

## Required Worker secrets

- `ADMIN_PASSWORD` — initial dashboard bootstrap password.
- `TOKEN_SECRET` — independent HMAC signing secret, at least 32 characters.
- `VELOZA_APP_API_KEY` — optional Android API key used with `X-VELOZA-API-KEY`.
- `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY` — Filebase credentials.
- Provider-specific secret names — add each as a Worker Secret and reference the exact name in the provider record.
- `GEMINI_API_KEY` — existing Gemini configuration.

Never commit secret values or place them in the Android source code.

## Database migration

For an existing D1 database, apply migrations in order. Migration `0008_generic_provider_registry.sql` creates the generic provider registry and removes legacy provider-only constraints from provider-attempt and download-history records without deleting their rows. Migration `0009_automation_execution_history.sql` adds scheduled-task execution history. For a new database, use the current `schema.sql`.

## Deployment

Run these from the repository's `backend/` directory after reviewing the existing remote migration state:

```bash
npx wrangler d1 migrations list veloza-db --remote
npx wrangler d1 migrations apply veloza-db --remote
npx wrangler secret put VELOZA_APP_API_KEY
npx wrangler deploy
```

Only apply migrations that are pending in the remote D1 history. Keep the existing Worker name, D1 binding/database ID, cron trigger, Filebase settings and Gemini secrets. Add each provider credential as a Worker Secret whose name matches the `VELOZA_PROVIDER_...` reference saved in the Admin Panel.

The Worker remains `veloza-backend`. Do not report a live provider success until an actual configured provider API test returns real options.


## YouTube engine integration

The YouTube provider uses the Render `yt-dlp-host` service through the Worker only. Configure these Cloudflare Worker secrets (never put the Render key in the Android APK):

- `YT_DLP_BASE_URL`: the HTTPS base URL of the Render service.
- `YT_DLP_API_KEY`: the Render `ADMIN_API_KEY` value.

The Worker requests metadata with `/get_info`, reads the completed `info.json` formats, presents supported video heights plus MP3 audio, then queues the selected `/get_video` or `/get_audio` task. It polls `/status/<task_id>` and transfers the authenticated `/files/...` result into the configured private Filebase bucket so Android DownloadManager can use a signed URL without an API-key header. Configure Filebase credentials for this delivery path. TikTok continues to use its existing provider implementation.
