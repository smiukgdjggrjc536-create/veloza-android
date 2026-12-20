package com.veloza.app

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import java.net.URI
import java.util.Locale

/**
 * Native downloader for direct, user-supplied public media-file URLs.
 * Web-page URLs are deliberately routed to the user's browser instead.
 */
object DownloadEngine {
    private val extensions = setOf("mp4", "m4v", "mov", "webm", "mp3", "m4a", "aac", "wav", "ogg", "flac")

    fun isDirectMediaUrl(url: String): Boolean {
        if (!UrlValidator.isHttpUrl(url)) return false
        val path = runCatching { URI(url.trim()).path?.substringAfterLast("/") }.getOrNull() ?: return false
        val extension = path.substringAfterLast('.', "").lowercase(Locale.ROOT)
        return extension in extensions
    }

    fun enqueueProviderDownload(context: Context, url: String, mimeType: String): Long {
        val uri = Uri.parse(url.trim())
        require(uri.scheme == "https" && !uri.host.isNullOrBlank()) { "A secure HTTPS download URL is required." }
        val extension = when (mimeType.lowercase(Locale.ROOT)) {
            "video/mp4" -> "mp4"
            "video/webm" -> "webm"
            "audio/mp4" -> "m4a"
            "audio/mpeg" -> "mp3"
            else -> "bin"
        }
        val request = DownloadManager.Request(uri)
            .setTitle("VELOZA media download")
            .setDescription("Downloading your selected format")
            .setMimeType(mimeType)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(false)
            .setDestinationInExternalPublicDir(
                Environment.DIRECTORY_DOWNLOADS,
                "VELOZA_${System.currentTimeMillis()}.$extension"
            )
        val manager = context.getSystemService(DownloadManager::class.java)
            ?: error("Android Download Manager is unavailable.")
        return manager.enqueue(request)
    }

    fun enqueue(context: Context, url: String): Long {
        require(isDirectMediaUrl(url)) { "A direct media-file URL is required." }
        val uri = Uri.parse(url.trim())
        val extension = uri.lastPathSegment.orEmpty().substringAfterLast('.', "media")
            .lowercase(Locale.ROOT).filter { it.isLetterOrDigit() }.take(8)
        val request = DownloadManager.Request(uri)
            .setTitle("VELOZA media download")
            .setDescription("Downloading your selected media")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(false)
            .setDestinationInExternalPublicDir(
                Environment.DIRECTORY_DOWNLOADS,
                "VELOZA_${System.currentTimeMillis()}.$extension"
            )
        val manager = context.getSystemService(DownloadManager::class.java)
            ?: error("Android Download Manager is unavailable.")
        return manager.enqueue(request)
    }
}
