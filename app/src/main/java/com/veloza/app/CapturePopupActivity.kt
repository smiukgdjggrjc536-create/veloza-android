package com.veloza.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentPaste
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.veloza.app.source.SourceAction
import com.veloza.app.source.SourceResolver

private val PopupBg = Color(0xFF101116)
private val PopupCard = Color(0xFF1B1D25)
private val PopupBlue = Color(0xFF2684FF)
private val PopupMuted = Color(0xFFAEB4C2)

class CapturePopupActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.setBackgroundDrawableResource(android.R.color.transparent)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
        window.setDimAmount(0.48f)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = PopupBlue, surface = PopupCard)) {
                CapturePopup(
                    onClose = { finish() },
                    onDownload = { url ->
                        val resolution = SourceResolver().resolve(url)
                        if (resolution.action == SourceAction.DIRECT_DOWNLOAD) {
                            runCatching { DownloadEngine.enqueue(this, url) }
                                .onSuccess { finish() }
                                .onFailure { errorMessage = it.message ?: "Download could not start." }
                        } else {
                            statusMessage = resolution.message
                        }
                    },
                    readClipboard = { readCopiedUrl() }
                )
            }
        }
    }

    private var errorMessage by mutableStateOf("")
    private var statusMessage by mutableStateOf("")

    private fun readCopiedUrl(): String {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip: ClipData? = clipboard.primaryClip
        return clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString()?.trim().orEmpty()
    }
}

@Composable
private fun CapturePopup(
    onClose: () -> Unit,
    onDownload: (String) -> Unit,
    readClipboard: () -> String
) {
    val media by ActiveMediaStore.snapshot
    var url by remember { mutableStateOf("") }
    var feedback by remember { mutableStateOf("") }
    val resolution = remember(url) { if (url.isBlank()) null else SourceResolver().resolve(url) }

    Box(
        Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.48f)).clickable(onClick = onClose),
        contentAlignment = Alignment.BottomCenter
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth().clickable(enabled = false) {}.padding(horizontal = 10.dp, vertical = 12.dp),
            color = PopupBg,
            shape = RoundedCornerShape(28.dp),
            tonalElevation = 8.dp
        ) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.align(Alignment.CenterHorizontally).width(42.dp).height(4.dp).background(PopupMuted, RoundedCornerShape(8.dp)))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("VELOZA", color = PopupBlue, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                        Text("QUICK DOWNLOAD", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    }
                    IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, contentDescription = "Close", tint = PopupMuted) }
                }
                Surface(color = PopupCard, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp)) {
                        Text("NOW PLAYING", color = PopupMuted, style = MaterialTheme.typography.labelSmall)
                        Spacer(Modifier.height(5.dp))
                        Text(media?.title ?: "No media details detected", color = Color.White, fontWeight = FontWeight.SemiBold)
                        Text(
                            listOfNotNull(media?.appLabel, media?.artist).joinToString(" · ").ifBlank { "Play a video in YouTube or TikTok" },
                            color = PopupMuted,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
                OutlinedTextField(
                    value = url,
                    onValueChange = { url = it; feedback = "" },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    placeholder = { Text("Paste a video or direct media link") },
                    label = { Text("Video link") },
                    trailingIcon = {
                        IconButton(onClick = {
                            val copied = readClipboard()
                            if (copied.isNotBlank()) { url = copied; feedback = "Clipboard link added." }
                            else feedback = "No copied link found. Use Share → VELOZA from the video app."
                        }) { Icon(Icons.Outlined.ContentPaste, contentDescription = "Paste link") }
                    },
                    shape = RoundedCornerShape(14.dp)
                )
                if (resolution != null) {
                    Text(resolution.message, color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                } else {
                    Text(
                        "Quick Settings can read the active media title when the player exposes it, but Android does not provide the video's download URL. Paste the link or use Share → VELOZA to identify supported download options.",
                        color = PopupMuted,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
                Button(
                    onClick = { if (url.isNotBlank()) onDownload(url) else feedback = "Paste a video link first." },
                    enabled = url.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().height(54.dp),
                    shape = RoundedCornerShape(18.dp)
                ) {
                    Icon(Icons.Outlined.Download, contentDescription = null)
                    Spacer(Modifier.width(9.dp))
                    Text("Continue to download")
                }
                if (feedback.isNotBlank()) Text(feedback, color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                TextButton(onClick = onClose, modifier = Modifier.align(Alignment.CenterHorizontally)) { Text("Close panel", color = PopupMuted) }
            }
        }
    }
}
