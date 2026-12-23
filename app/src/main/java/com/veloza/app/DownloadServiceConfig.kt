package com.veloza.app

/**
 * Reserved client contract for a future, user-owned VELOZA download service.
 *
 * No network calls are made by the current app. Do not embed a permanent shared
 * secret in an APK: every value shipped in a client can be extracted. The future
 * service should issue short-lived, scoped credentials after authenticating a
 * user/device, and enforce source permissions server-side.
 */
object DownloadServiceConfig {
    const val BASE_URL: String = ""
    const val API_KEY: String = ""

    val isConfigured: Boolean
        get() = BASE_URL.startsWith("https://") && API_KEY.isNotBlank()

    const val AUTH_HEADER = "Authorization"
    const val API_VERSION_HEADER = "X-VELOZA-API-VERSION"
    const val API_VERSION = "1"
}
