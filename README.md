# VELOZA Android

Native Android media-link utility built with Kotlin and Jetpack Compose.

## Current foundation
- Branded animated splash screen and native dark UI
- Back navigation with confirm-before-exit dialog
- Android Share Sheet text-link intake
- Quick Settings tile opens the Smart Capture bottom sheet
- Optional Notification Access integration using Android MediaSessionManager
- Active media title, artist, source app label and playback-state detection where the source app publishes a media session
- Honest source status: no fabricated download qualities or progress
- GitHub Actions unit-test and debug-APK workflow

## Smart Capture setup
1. Install VELOZA.
2. Open Smart Capture and choose **Grant notification access**.
3. Enable VELOZA in Android Notification Access settings.
4. Add **VELOZA Capture** from Quick Settings > Edit.
5. Start media in an app that publishes a media session, then tap the VELOZA tile.

Android media-session metadata is not a media file or a downloadable stream URL. Not all apps publish a session or expose title/artist data. The feature does not read other apps' notification text, scrape their screens, bypass DRM, or extract protected streams. A user can instead share a link to VELOZA.

## Build
- `gradle testDebugUnitTest`
- `gradle assembleDebug`

## Direct download and browser fallback (v0.4.0)
- Public direct media-file URLs with supported extensions (MP4/M4V/MOV/WebM, MP3/M4A/AAC/WAV/OGG/FLAC) are handed to Android DownloadManager.
- Provider/web-page URLs open in the user's browser so the provider's own permitted download flow can be used.
- This is not a general website extractor. Media-session metadata does not reveal a stream URL, and browser cookies/private app sessions are not copied into VELOZA.
- HLS playlists, DRM-protected streams, login-gated content, and private app streams are not extracted.
- Downloads appear in Android's Downloads area and the system download notification.
