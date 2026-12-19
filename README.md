# VELOZA Android

Native Android media-link utility built with Kotlin and Jetpack Compose.

## Current features
- Animated branded splash screen
- Back navigation with confirm-before-exit dialog
- URL validation flow
- VELOZA Quick Settings tile opening an animated Quick Capture bottom sheet
- GitHub Actions debug APK workflow

## Quick Settings tile
After installing the app, open Android Quick Settings, tap Edit, and add **VELOZA Capture**. Tapping it opens VELOZA's Quick Capture panel.

Android does not give ordinary apps access to another app's rendered video or protected stream URL. The tile is a fast entry point; use Android Share or paste a link. Notification-listener access may expose media-session metadata for some apps, but does not provide media bytes or guarantee a downloadable URL. VELOZA does not scrape Accessibility content, capture other apps' screens, use private APIs, or bypass DRM.

## Build
- `gradle testDebugUnitTest`
- `gradle assembleDebug`
