package com.veloza.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val PopupBg = Color(0xFF0B0D13)
private val PopupPanel = Color(0xFF171C27)
private val PopupRaised = Color(0xFF222A38)
private val PopupBlue = Color(0xFF3988FF)
private val PopupMuted = Color(0xFFA5AFBF)

class CapturePopupActivity : ComponentActivity() {
    private var sharedText by mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        sharedText = extractText(intent)
        window.setBackgroundDrawableResource(android.R.color.transparent)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
        window.setDimAmount(0.42f)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = PopupBlue, surface = PopupPanel)) {
                ShareDownloadPanel(
                    sharedText = sharedText,
                    onClose = { finish() },
                    onDirectDownload = { url ->
                        runCatching { DownloadEngine.enqueue(this, url) }
                            .fold(
                                onSuccess = { "Your download has started." },
                                onFailure = { "This file could not be downloaded. Check the link and try again." }
                            )
                    }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        sharedText = extractText(intent)
    }

    private fun extractText(intent: Intent?): String =
        intent?.takeIf { it.action == Intent.ACTION_SEND }
            ?.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
}

@Composable
private fun ShareDownloadPanel(
    sharedText: String,
    onClose: () -> Unit,
    onDirectDownload: (String) -> String
) {
    val host = remember(sharedText) {
        runCatching { java.net.URI(sharedText).host?.lowercase().orEmpty() }.getOrDefault("")
    }
    val source = when {
        host == "youtube.com" || host.endsWith(".youtube.com") || host == "youtu.be" -> "YouTube"
        host == "tiktok.com" || host.endsWith(".tiktok.com") -> "TikTok"
        else -> "Media link"
    }
    val isDirect = remember(sharedText) { DownloadEngine.isDirectMediaUrl(sharedText) }
    var feedback by remember { mutableStateOf("") }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
    Column(
        Modifier.fillMaxWidth().background(PopupBg, RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
            .navigationBarsPadding().padding(horizontal = 20.dp).padding(top = 12.dp, bottom = 26.dp),
        verticalArrangement = Arrangement.spacedBy(13.dp)
    ) {
        Box(Modifier.width(42.dp).height(4.dp).background(PopupMuted, RoundedCornerShape(8.dp)).align(Alignment.CenterHorizontally))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("VELOZA", color = Color.White, fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp)
                Text("$source · Shared link", color = PopupMuted, style = MaterialTheme.typography.bodySmall)
            }
            IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, contentDescription = "Close", tint = PopupMuted) }
        }
        Surface(color = PopupPanel, shape = RoundedCornerShape(17.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(15.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("SHARED MEDIA", color = PopupMuted, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                Text(sharedText.ifBlank { "No link was shared." }, color = Color.White, maxLines = 3)
            }
        }
        Text("Download options", color = Color.White, fontWeight = FontWeight.SemiBold)
        Surface(color = PopupRaised, shape = RoundedCornerShape(15.dp), modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.padding(15.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Download, null, tint = PopupBlue)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(if (isDirect) "Original file" else "No options available", color = Color.White, fontWeight = FontWeight.Medium)
                    Text(if (isDirect) "Original quality" else "This link is not supported in the current version.", color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                }
                Text(if (isDirect) "READY" else "—", color = PopupMuted, style = MaterialTheme.typography.labelSmall)
            }
        }
        Button(
            onClick = { feedback = onDirectDownload(sharedText) },
            enabled = isDirect,
            modifier = Modifier.fillMaxWidth().height(54.dp),
            shape = RoundedCornerShape(17.dp)
        ) {
            Icon(Icons.Outlined.Download, contentDescription = null)
            Spacer(Modifier.width(9.dp))
            Text("Download")
        }
        if (feedback.isNotBlank()) Text(feedback, color = PopupMuted, style = MaterialTheme.typography.bodySmall)
    }
    }
}
