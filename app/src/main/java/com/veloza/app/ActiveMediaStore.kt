package com.veloza.app

import androidx.compose.runtime.State
import androidx.compose.runtime.mutableStateOf

data class ActiveMedia(
    val title: String,
    val artist: String?,
    val appLabel: String,
    val isPlaying: Boolean
)

object ActiveMediaStore {
    private val _snapshot = mutableStateOf<ActiveMedia?>(null)
    val snapshot: State<ActiveMedia?> = _snapshot

    fun update(value: ActiveMedia?) {
        _snapshot.value = value
    }
}
