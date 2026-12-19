package com.veloza.app

import android.content.ComponentName
import android.media.MediaMetadata
import android.media.session.MediaSessionManager
import android.media.session.MediaController
import android.media.session.PlaybackState
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class VelozaMediaListenerService : NotificationListenerService() {\n    private val sessionManager: MediaSessionManager\n        get() = getSystemService(MediaSessionManager::class.java)
    private val callbacks = mutableMapOf<MediaController, MediaController.Callback>()

    override fun onListenerConnected() {
        super.onListenerConnected()
        refreshSessions()
    }

    override fun onListenerDisconnected() {
        callbacks.forEach { (controller, callback) -> runCatching { controller.unregisterCallback(callback) } }
        callbacks.clear()
        ActiveMediaStore.update(null)
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        refreshSessions()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        refreshSessions()
    }

    private fun refreshSessions() {
        val sessions = runCatching {
            sessionManager.getActiveSessions(
                ComponentName(this, VelozaMediaListenerService::class.java)
            )
        }.getOrNull() ?: return

        val activeControllers = sessions.toSet()
        callbacks.keys.filter { it !in activeControllers }.forEach { controller ->
            callbacks.remove(controller)?.let { callback ->
                runCatching { controller.unregisterCallback(callback) }
            }
        }

        sessions.forEach { controller ->
            if (!callbacks.containsKey(controller)) {
                val callback = object : MediaController.Callback() {
                    override fun onMetadataChanged(metadata: MediaMetadata?) {
                        publishBestSession()
                    }
                    override fun onPlaybackStateChanged(state: PlaybackState?) {
                        publishBestSession()
                    }
                    override fun onSessionDestroyed() {
                        refreshSessions()
                    }
                }
                callbacks[controller] = callback
                runCatching { controller.registerCallback(callback) }
            }
        }
        publishBestSession(sessions)
    }

    private fun publishBestSession(controllers: List<MediaController>? = null) {
        val sessions = controllers ?: runCatching {
            mediaSessionManager.getActiveSessions(
                ComponentName(this, VelozaMediaListenerService::class.java)
            )
        }.getOrNull().orEmpty()

        val candidate = sessions
            .mapNotNull { controller ->
                val metadata = controller.metadata ?: return@mapNotNull null
                val title = metadata.getString(MediaMetadata.METADATA_KEY_TITLE)
                    ?: metadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
                    ?: return@mapNotNull null
                val state = controller.playbackState?.state
                val playing = state == PlaybackState.STATE_PLAYING ||
                    state == PlaybackState.STATE_BUFFERING
                Triple(controller, title, playing)
            }
            .sortedByDescending { it.third }
            .firstOrNull()

        if (candidate == null) {
            ActiveMediaStore.update(null)
            return
        }

        val (controller, title, playing) = candidate
        val metadata = controller.metadata
        val appLabel = runCatching {
            packageManager.getApplicationLabel(
                packageManager.getApplicationInfo(controller.packageName, 0)
            ).toString()
        }.getOrDefault(controller.packageName)

        ActiveMediaStore.update(
            ActiveMedia(
                title = title,
                artist = metadata?.getString(MediaMetadata.METADATA_KEY_ARTIST)
                    ?: metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST),
                appLabel = appLabel,
                isPlaying = playing
            )
        )
    }
}
