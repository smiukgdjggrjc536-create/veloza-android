# VELOZA Android

A native Android media-link utility built with Kotlin and Jetpack Compose.

## Current milestone: Android foundation

- Native Kotlin + Jetpack Compose UI
- Home, add-link, options, status, history and settings screens
- Basic HTTP/HTTPS URL-prefix validation
- Dark-first Material 3 theme
- GitHub Actions debug APK build
- No WebView, tracking SDK, credentials, or unnecessary runtime permissions

> This foundation does not download media yet. A source-specific integration must be implemented and verified before the app can offer real formats or downloads. It will not bypass DRM, paywalls, authentication, or platform access controls.

## Build

Requires JDK 17 and Android SDK platform 36.

```bash
gradle testDebugUnitTest
gradle assembleDebug
```

APK output: `app/build/outputs/apk/debug/app-debug.apk`.

## Project structure

- `app/src/main/java/com/veloza/app` — Android application and Compose UI
- `app/src/test` — JVM unit tests
- `.github/workflows/android.yml` — automated build and APK artifact upload

## CI note
GitHub Actions uses the runner-provided Android SDK and publishes the debug APK as a workflow artifact.

The CI workflow is maintained on this development branch and is triggered by pushes and pull requests.
