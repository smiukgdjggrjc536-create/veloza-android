package com.veloza.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.MusicNote
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val SheetBg = Color(0xFF0A0C12)
private val SheetCard = Color(0xFF171B24)
private val SheetCard2 = Color(0xFF202631)
private val SheetBlue = Color(0xFF1685FF)
private val SheetMuted = Color(0xFF9BA5B5)
private val SheetLine = Color(0xFF2A3240)

class CapturePopupActivity : ComponentActivity() {
    private var sharedText by mutableStateOf("")
    private var sharedTitle by mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        readShare(intent)
        window.setBackgroundDrawableResource(android.R.color.transparent)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
        window.setDimAmount(0.58f)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = SheetBlue, surface = SheetCard)) {
                ShareDownloadPanel(
                    sharedText = sharedText,
                    sharedTitle = sharedTitle,
                    onClose = { finish() },
                    onDownload = {
                        runCatching { DownloadEngine.enqueue(this, sharedText) }
                            .fold(
                                onSuccess = { "Download started" },
                                onFailure = { "This download is not available yet." }
                            )
                    }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        readShare(intent)
    }

    private fun readShare(intent: Intent?) {
        sharedText = intent?.takeIf { it.action == Intent.ACTION_SEND }
            ?.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        sharedTitle = intent?.getStringExtra(Intent.EXTRA_TITLE)?.trim().orEmpty()
    }
}

private enum class MediaTab { MUSIC, VIDEO, MORE }

@Composable
private fun ShareDownloadPanel(
    sharedText: String,
    sharedTitle: String,
    onClose: () -> Unit,
    onDownload: () -> String
) {
    val host = remember(sharedText) {
        runCatching { java.net.URI(sharedText).host?.lowercase().orEmpty() }.getOrDefault("")
    }
    val source = when {
        host == "youtube.com" || host.endsWith(".youtube.com") || host == "youtu.be" -> "YouTube"
        host == "tiktok.com" || host.endsWith(".tiktok.com") -> "TikTok"
        else -> "Media"
    }
    val isDirect = remember(sharedText) { DownloadEngine.isDirectMediaUrl(sharedText) }
    val title = sharedTitle.takeIf { it.isNotBlank() } ?: when (source) {
        "YouTube" -> "YouTube video"
        "TikTok" -> "TikTok video"
        else -> "Shared media"
    }
    var tab by remember { mutableStateOf(MediaTab.VIDEO) }
    var selected by remember(isDirect) { mutableStateOf(if (isDirect) "original" else "") }
    var feedback by remember { mutableStateOf("") }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
        Column(
            Modifier.fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp))
                .background(Brush.verticalGradient(listOf(Color(0xFF191E29), SheetBg)))
                .navigationBarsPadding()
                .padding(start = 18.dp, end = 18.dp, top = 10.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                Modifier.width(48.dp).height(5.dp).clip(CircleShape)
                    .background(Color(0xFF7D8797)).align(Alignment.CenterHorizontally)
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(66.dp).clip(RoundedCornerShape(15.dp))
                        .background(Brush.linearGradient(listOf(Color(0xFF183B70), Color(0xFF17202F)))),
                    contentAlignment = Alignment.Center
                ) {
                    when (source) {
                        "YouTube" -> Icon(Icons.Outlined.PlayArrow, null, tint = Color.White, modifier = Modifier.size(37.dp))
                        "TikTok" -> Text("♪", color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Bold)
                        else -> Icon(Icons.Outlined.VideoLibrary, null, tint = Color.White, modifier = Modifier.size(32.dp))
                    }
                }
                Spacer(Modifier.width(13.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(title, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(source, color = SheetMuted, fontSize = 13.sp, maxLines = 1)
                }
                IconButton(onClick = onClose, modifier = Modifier.size(42.dp).background(Color(0xFF242B37), CircleShape)) {
                    Icon(Icons.Outlined.Close, contentDescription = "Close", tint = Color.White)
                }
            }

            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color(0xFF111722)).padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                TabItem("Music", Icons.Outlined.MusicNote, tab == MediaTab.MUSIC, Modifier.weight(1f)) { tab = MediaTab.MUSIC }
                TabItem("Video", Icons.Outlined.PlayArrow, tab == MediaTab.VIDEO, Modifier.weight(1f)) { tab = MediaTab.VIDEO }
                TabItem("More", Icons.Outlined.Apps, tab == MediaTab.MORE, Modifier.weight(1f)) { tab = MediaTab.MORE }
            }

            when (tab) {
                MediaTab.MUSIC -> {
                    SectionLabel("AUDIO")
                    FormatOption("Fast audio", "MP3", "—", selected == "audio-fast", false) { selected = "audio-fast" }
                    FormatOption("High quality audio", "128 KBPS", "—", selected == "audio-hq", false) { selected = "audio-hq" }
                }
                MediaTab.VIDEO -> {
                    SectionLabel("VIDEO")
                    FormatOption("Standard quality", "360P", "—", selected == "360", false) { selected = "360" }
                    FormatOption("High quality", "720P", "—", selected == "720", false, true) { selected = "720" }
                    if (isDirect) {
                        FormatOption("Original file", "ORIGINAL", "Ready", selected == "original", true) { selected = "original" }
                    }
                }
                MediaTab.MORE -> {
                    SectionLabel("AVAILABLE ACTIONS")
                    FormatOption("Original file", "SOURCE", if (isDirect) "Ready" else "Unavailable", selected == "original", isDirect) { selected = "original" }
                    Text(
                        "Additional formats will appear when they are supported.",
                        color = SheetMuted, style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp)
                    )
                }
            }

            if (!isDirect) {
                Text(
                    "Download formats aren't available for this link yet.",
                    color = SheetMuted, fontSize = 12.sp,
                    modifier = Modifier.padding(start = 3.dp)
                )
            }

            Button(
                onClick = { feedback = onDownload() },
                enabled = isDirect && selected == "original",
                modifier = Modifier.fillMaxWidth().height(62.dp),
                shape = RoundedCornerShape(40.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = SheetBlue,
                    disabledContainerColor = Color(0xFF273142),
                    contentColor = Color.White,
                    disabledContentColor = Color(0xFF78869A)
                )
            ) {
                Icon(Icons.Outlined.Download, contentDescription = null, modifier = Modifier.size(27.dp))
                Spacer(Modifier.width(10.dp))
                Text("Download Now", fontSize = 18.sp, fontWeight = FontWeight.Bold)
            }
            if (feedback.isNotBlank()) {
                Text(feedback, color = SheetMuted, fontSize = 12.sp, modifier = Modifier.align(Alignment.CenterHorizontally))
            }
        }
    }
}

@Composable
private fun TabItem(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    selected: Boolean,
    modifier: Modifier,
    onClick: () -> Unit
) {
    val bg by animateColorAsState(if (selected) Color(0xFF142D50) else Color.Transparent, label = "tabBackground")
    val tint = if (selected) SheetBlue else SheetMuted
    Column(
        modifier.clip(RoundedCornerShape(15.dp)).background(bg).clickable(onClick = onClick)
            .padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp)
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(22.dp))
        Text(label, color = if (selected) Color.White else SheetMuted, fontSize = 13.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
        if (selected) Box(Modifier.width(42.dp).height(3.dp).clip(CircleShape).background(SheetBlue))
    }
}

@Composable
private fun SectionLabel(label: String) {
    Text(label, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(top = 2.dp, start = 4.dp))
}

@Composable
private fun FormatOption(
    title: String,
    quality: String,
    size: String,
    selected: Boolean,
    enabled: Boolean,
    highlight: Boolean = false,
    onClick: () -> Unit
) {
    val stroke = if (selected && enabled) SheetBlue else Color.Transparent
    Row(
        Modifier.fillMaxWidth().height(62.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(if (selected && enabled) Color(0xFF14243A) else SheetCard)
            .border(if (selected && enabled) 1.5.dp else 1.dp, if (selected && enabled) stroke else SheetLine, RoundedCornerShape(18.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 13.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.size(39.dp).clip(CircleShape).background(Color(0xFF252E3C)), contentAlignment = Alignment.Center) {
            Icon(
                if (quality.contains("MP3") || quality.contains("KBPS")) Icons.Outlined.MusicNote else Icons.Outlined.PlayArrow,
                contentDescription = null,
                tint = if (enabled) Color(0xFF80B9FF) else SheetMuted,
                modifier = Modifier.size(22.dp)
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                Text(title, color = if (enabled) Color.White else SheetMuted, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                Surface(color = if (highlight) SheetBlue else Color(0xFF344052), shape = RoundedCornerShape(7.dp)) {
                    Text(quality, color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp))
                }
            }
        }
        Text(size, color = SheetMuted, fontSize = 12.sp)
        Spacer(Modifier.width(10.dp))
        Box(
            Modifier.size(22.dp).border(2.dp, if (selected && enabled) SheetBlue else Color(0xFF687486), CircleShape)
                .background(if (selected && enabled) SheetBlue else Color.Transparent, CircleShape),
            contentAlignment = Alignment.Center
        ) {
            if (selected && enabled) Text("✓", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        }
    }
}
