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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.MusicNote
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import java.net.URI

private val SheetBg = Color(0xFF0A0C12)
private val SheetCard = Color(0xFF171B24)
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
                    onClose = { finish() }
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
        val raw = intent?.takeIf { it.action == Intent.ACTION_SEND }
            ?.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
        sharedText = extractUrl(raw)
        sharedTitle = intent?.getStringExtra(Intent.EXTRA_TITLE)?.trim().orEmpty()
    }

    private fun extractUrl(text: String): String {
        val candidate = Regex("https?://[^\\s]+", RegexOption.IGNORE_CASE)
            .find(text)?.value?.trimEnd('.', ',', ')', ']', '}', '>')
            .orEmpty()
        return candidate.takeIf { UrlValidator.isHttpUrl(it) }.orEmpty()
    }
}

private enum class MediaTab { MUSIC, VIDEO, MORE }

@Composable
private fun ShareDownloadPanel(
    sharedText: String,
    sharedTitle: String,
    onClose: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val host = remember(sharedText) {
        runCatching { URI(sharedText).host?.lowercase().orEmpty() }.getOrDefault("")
    }
    val source = when {
        host == "youtube.com" || host.endsWith(".youtube.com") || host == "youtu.be" -> "YouTube"
        host == "tiktok.com" || host.endsWith(".tiktok.com") -> "TikTok"
        else -> "Media"
    }
    val title = sharedTitle.takeIf { it.isNotBlank() } ?: when (source) {
        "YouTube" -> "YouTube video"
        "TikTok" -> "TikTok video"
        else -> "Shared media"
    }

    var tab by remember { mutableStateOf(MediaTab.VIDEO) }
    var options by remember(sharedText) { mutableStateOf<List<BackendOption>>(emptyList()) }
    var selectedId by remember(sharedText) { mutableStateOf("") }
    var loading by remember(sharedText) { mutableStateOf(sharedText.isNotBlank()) }
    var downloading by remember { mutableStateOf(false) }
    var feedback by remember(sharedText) { mutableStateOf("") }
    var jobId by remember(sharedText) { mutableStateOf("") }

    LaunchedEffect(sharedText) {
        options = emptyList()
        selectedId = ""
        jobId = ""
        if (sharedText.isBlank()) {
            loading = false
            feedback = "No supported link was received."
            return@LaunchedEffect
        }
        loading = true
        feedback = ""
        try {
            val providerSource = BackendApi.findProviderSource(sharedText)
            if (providerSource == null) {
                feedback = "This source is not available right now."
            } else {
                val job = BackendApi.createJob(providerSource, sharedText)
                jobId = job.jobId
                options = job.options
                val firstVideo = job.options.firstOrNull { it.mimeType.substringBefore(';').trim().startsWith("video/") }
                val firstAudio = job.options.firstOrNull { it.mimeType.substringBefore(';').trim().startsWith("audio/") }
                tab = when {
                    firstVideo != null -> MediaTab.VIDEO
                    firstAudio != null -> MediaTab.MUSIC
                    job.options.isNotEmpty() -> MediaTab.MORE
                    else -> MediaTab.VIDEO
                }
                selectedId = (firstVideo ?: firstAudio ?: job.options.firstOrNull())?.id.orEmpty()
                if (job.options.isEmpty()) {
                    feedback = "No downloadable formats were returned for this link."
                }
            }
        } catch (_: Exception) {
            feedback = "Could not load download options. Please try again."
        } finally {
            loading = false
        }
    }

    val visibleOptions = when (tab) {
        MediaTab.MUSIC -> options.filter { it.mimeType.startsWith("audio/") }
        MediaTab.VIDEO -> options.filter { it.mimeType.startsWith("video/") }
        MediaTab.MORE -> options
    }
    val selectedOption = visibleOptions.firstOrNull { it.id == selectedId }
        ?: visibleOptions.firstOrNull()

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
        Column(
            Modifier.fillMaxWidth().fillMaxHeight(0.94f)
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
                    Modifier.size(58.dp).clip(RoundedCornerShape(15.dp))
                        .background(Color(0xFF172B47)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Outlined.PlayArrow, null, tint = Color.White, modifier = Modifier.size(34.dp))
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
                TabItem("Music", Icons.Outlined.MusicNote, tab == MediaTab.MUSIC, Modifier.weight(1f)) {
                    tab = MediaTab.MUSIC
                    selectedId = options.firstOrNull { it.mimeType.substringBefore(';').trim().startsWith("audio/") }?.id.orEmpty()
                }
                TabItem("Video", Icons.Outlined.PlayArrow, tab == MediaTab.VIDEO, Modifier.weight(1f)) {
                    tab = MediaTab.VIDEO
                    selectedId = options.firstOrNull { it.mimeType.substringBefore(';').trim().startsWith("video/") }?.id.orEmpty()
                }
                TabItem("More", Icons.Outlined.Apps, tab == MediaTab.MORE, Modifier.weight(1f)) {
                    tab = MediaTab.MORE
                    selectedId = options.firstOrNull()?.id.orEmpty()
                }
            }

            Text(
                when (tab) {
                    MediaTab.MUSIC -> "AUDIO FORMATS"
                    MediaTab.VIDEO -> "VIDEO FORMATS"
                    MediaTab.MORE -> "AVAILABLE FORMATS"
                },
                color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp,
                modifier = Modifier.padding(top = 2.dp, start = 4.dp)
            )

            Column(
                Modifier.weight(1f, fill = true).fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
            when {
                loading -> {
                    Row(Modifier.fillMaxWidth().padding(vertical = 22.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(color = SheetBlue, modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                        Spacer(Modifier.width(12.dp))
                        Text("Loading available formats…", color = SheetMuted, fontSize = 13.sp)
                    }
                }
                visibleOptions.isEmpty() -> {
                    Text(
                        if (options.isEmpty()) feedback.ifBlank { "No formats are available for this link." }
                        else "No formats are available in this category.",
                        color = SheetMuted, fontSize = 13.sp,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 18.dp)
                    )
                }
                else -> {
                    visibleOptions.forEach { option ->
                        val selected = selectedOption?.id == option.id
                        FormatOption(
                            title = option.label,
                            mimeType = option.mimeType,
                            size = option.estimatedBytes?.takeIf { it > 0 }?.let { formatBytes(it) } ?: "",
                            selected = selected
                        ) { selectedId = option.id }
                    }
                }
            }
            }

            Button(
                onClick = {
                    val option = selectedOption
                    if (option != null && jobId.isNotBlank() && !downloading) {
                        scope.launch {
                            downloading = true
                            feedback = ""
                            try {
                                val downloadUrl = BackendApi.selectOption(jobId, option.id)
                                DownloadEngine.enqueueProviderDownload(context, downloadUrl, option.mimeType)
                                feedback = "Download started. Check your notifications."
                            } catch (_: Exception) {
                                feedback = "Download could not start. Please try again."
                            } finally {
                                downloading = false
                            }
                        }
                    }
                },
                enabled = !loading && !downloading && selectedOption != null && jobId.isNotBlank(),
                modifier = Modifier.fillMaxWidth().height(58.dp),
                shape = RoundedCornerShape(40.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = SheetBlue,
                    disabledContainerColor = Color(0xFF273142),
                    contentColor = Color.White,
                    disabledContentColor = Color(0xFF78869A)
                )
            ) {
                if (downloading) {
                    CircularProgressIndicator(color = Color.White, modifier = Modifier.size(21.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.width(10.dp))
                    Text("Preparing download…", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                } else {
                    Icon(Icons.Outlined.Download, contentDescription = null, modifier = Modifier.size(25.dp))
                    Spacer(Modifier.width(10.dp))
                    Text("Download Now", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                }
            }
            if (feedback.isNotBlank() && !loading) {
                Text(feedback, color = SheetMuted, fontSize = 12.sp, modifier = Modifier.align(Alignment.CenterHorizontally))
            }
        }
    }
}

private fun formatBytes(bytes: Long): String = when {
    bytes >= 1024L * 1024L -> String.format("%.1f MB", bytes / (1024.0 * 1024.0))
    bytes >= 1024L -> String.format("%.0f KB", bytes / 1024.0)
    else -> "$bytes B"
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
private fun FormatOption(
    title: String,
    mimeType: String,
    size: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    Row(
        Modifier.fillMaxWidth().height(62.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(if (selected) Color(0xFF14243A) else SheetCard)
            .border(if (selected) 1.5.dp else 1.dp, if (selected) SheetBlue else SheetLine, RoundedCornerShape(18.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 13.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.size(39.dp).clip(CircleShape).background(Color(0xFF252E3C)), contentAlignment = Alignment.Center) {
            Icon(
                if (mimeType.startsWith("audio/")) Icons.Outlined.MusicNote else Icons.Outlined.PlayArrow,
                contentDescription = null,
                tint = Color(0xFF80B9FF),
                modifier = Modifier.size(22.dp)
            )
        }
        Spacer(Modifier.width(12.dp))
        Text(title, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (size.isNotBlank()) Text(size, color = SheetMuted, fontSize = 12.sp)
        Spacer(Modifier.width(10.dp))
        Box(
            Modifier.size(22.dp).border(2.dp, if (selected) SheetBlue else Color(0xFF687486), CircleShape)
                .background(if (selected) SheetBlue else Color.Transparent, CircleShape),
            contentAlignment = Alignment.Center
        ) {
            if (selected) Text("✓", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        }
    }
}
