# VELOZA Download Service Contract (Reserved)

This contract is documentation only. The Android app does not call a download service in version 0.7.0.

## Client configuration

- Base URL: HTTPS only; supplied when the user's service is ready.
- API version header: `X-VELOZA-API-VERSION: 1`
- Authentication: `Authorization: Bearer <short-lived-scoped-token>`
- Do not ship a permanent API secret in the APK. APK contents are extractable. The service should issue short-lived credentials after authenticating a user/device and enforce quotas and source permissions server-side.

## Endpoints reserved for the future service

### Create a job

`POST /v1/jobs`

Request:
```json
{
  "source": "youtube",
  "sharedUrl": "https://example.com/shared-item",
  "mediaType": "video"
}
```

Response:
```json
{
  "jobId": "opaque-job-id",
  "status": "awaiting_selection",
  "options": [
    {
      "id": "opaque-option-id",
      "label": "720p",
      "mimeType": "video/mp4",
      "estimatedBytes": 12345678
    }
  ]
}
```

The service must return only options it is authorized and technically able to provide. It must not invent qualities or bypass login walls, DRM, CAPTCHA, or platform access controls.

### Read job

`GET /v1/jobs/{jobId}`

Returns the current job state and available options.

### Select an option

`POST /v1/jobs/{jobId}/select`

Request:
```json
{ "optionId": "opaque-option-id" }
```

Response:
```json
{
  "downloadUrl": "https://temporary.example/signed-file",
  "expiresAt": "2026-12-23T18:00:00Z",
  "mimeType": "video/mp4"
}
```

Download URLs should be short-lived, scoped to one job, and delivered over HTTPS.

### Cancel a job

`POST /v1/jobs/{jobId}/cancel`

Response:
```json
{ "status": "cancelled" }
```

## Required service behavior

- Validate source host, URL scheme, redirects, content type, and response size.
- Authorize each requested source and media action.
- Apply rate limits, abuse prevention, job expiry, and audit logging.
- Never return internal provider credentials to the Android client.
- Return concise user-safe error codes; keep stack traces and diagnostics server-side.
- Treat user-provided URLs as untrusted input and block private-network/loopback targets to prevent SSRF.

## Current app behavior

- No network request is made to these endpoints.
- The backend project remains stored separately in the repository and is not deleted.
- Direct public media-file URLs are handled locally by Android Download Manager.
