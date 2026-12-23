package com.veloza.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentPaste
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.launch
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
    private var sharedText by mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        BackendApi.initialize(applicationContext)
        sharedText = sharedTextFrom(intent)
        window.setBackgroundDrawableResource(android.R.color.transparent)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
        window.setDimAmount(0.48f)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = PopupBlue, surface = PopupCard)) {
                CapturePopup(
                    initialUrl = sharedText,
                    onClose = { finish() },
                    onDownload = { rawUrl ->
                        val result = SourceResolver().resolve(rawUrl)
                        when (result.action) {
                            SourceAction.DIRECT_DOWNLOAD -> runCatching {
                                DownloadEngine.enqueue(this, result.directMediaUrl ?: rawUrl)
                            }.fold(
                                onSuccess = { "Added to Android Downloads. Check notifications for progress." },
                                onFailure = { it.message ?: "Could not start the download." }
                            )
                            SourceAction.OPEN_OFFICIAL_PROVIDER,
                            SourceAction.INVALID_URL -> result.message
                        }
                    },
                    readClipboard = { readCopiedUrl() }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        sharedText = sharedTextFrom(intent)
    }

    private fun sharedTextFrom(intent: Intent?): String {
        if (intent == null || intent.action != Intent.ACTION_SEND) return ""
        val candidates = listOfNotNull(
            intent.getStringExtra(Intent.EXTRA_TEXT),
            intent.getStringExtra(Intent.EXTRA_SUBJECT),
            intent.dataString,
            intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString()
        )
        return candidates.firstNotNullOfOrNull { text ->
            Regex("https?://[^\\s]+", RegexOption.IGNORE_CASE)
                .find(text)
                ?.value
                ?.trimEnd('.', ',', ';', ')', ']', '}')
        }.orEmpty()
    }

    private fun readCopiedUrl(): String {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip: ClipData? = clipboard.primaryClip
        return clip?.takeIf { it.itemCount > 0 }
            ?.getItemAt(0)?.coerceToText(this)?.toString()?.trim().orEmpty()
    }
}

@Composable
private fun CapturePopup(
    initialUrl: String,
    onClose: () -> Unit,
    onDownload: (String) -> String,
    readClipboard: () -> String
) {
    val media by ActiveMediaStore.snapshot
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var url by remember(initialUrl) { mutableStateOf(initialUrl) }
    var feedback by remember { mutableStateOf("") }
    var backendJob by remember { mutableStateOf<BackendJob?>(null) }
    var loading by remember { mutableStateOf(false) }
    val resolution = remember(url) { if (url.isBlank()) null else SourceResolver().resolve(url) }
    suspend fun loadBackendOptions(rawUrl: String) {
        val cleanUrl = rawUrl.trim()
        val sourceName = SourceResolver().resolve(cleanUrl).providerName
        val source = when (sourceName) {
            "TikTok" -> "tiktok"
            "YouTube" -> "youtube"
            else -> null
        }
        if (source == null) {
            feedback = "This source is not supported by the connected download service."
            return
        }
        loading = true
        feedback = "Checking available formats..."
        backendJob = null
        try {
            val job = BackendApi.createJob(source, cleanUrl)
            backendJob = job
            feedback = when (job.status) {
                "awaiting_selection" -> if (job.options.isEmpty()) "No downloadable formats were returned." else "Choose an available format below."
                "unsupported" -> if (source == "youtube") "YouTube downloads are not enabled in this build." else (job.errorCode ?: "This video is not supported.")
                "failed" -> job.errorCode ?: "The provider could not process this video."
                else -> "Request status: ${job.status}"
            }
        } catch (error: Exception) {
            feedback = error.message ?: "Could not connect to the download service."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(initialUrl) {
        if (initialUrl.isNotBlank()) {
            val initialResolution = SourceResolver().resolve(initialUrl.trim())
            if (initialResolution.providerName == "TikTok" || initialResolution.providerName == "YouTube") {
                loadBackendOptions(initialUrl)
            }
        }
    }

    Box(
        Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.48f)).clickable(onClick = onClose),
        contentAlignment = Alignment.BottomCenter
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth().clickable(enabled = false) {}
                .padding(horizontal = 10.dp, vertical = 12.dp),
            color = PopupBg, shape = RoundedCornerShape(28.dp), tonalElevation = 8.dp
        ) {
            Column(Modifier.padding(20.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.align(Alignment.CenterHorizontally).width(42.dp).height(4.dp)
                    .background(PopupMuted, RoundedCornerShape(8.dp)))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("VELOZA", color = PopupBlue, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                        Text("QUICK DOWNLOAD", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    }
                    IconButton(onClick = onClose) {
                        Icon(Icons.Outlined.Close, contentDescription = "Close", tint = PopupMuted)
                    }
                }
                Surface(color = PopupCard, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp)) {
                        Text("NOW PLAYING", color = PopupMuted, style = MaterialTheme.typography.labelSmall)
                        Spacer(Modifier.height(5.dp))
                        Text(media?.title ?: "Share a video link", color = Color.White, fontWeight = FontWeight.SemiBold)
                        Text(listOfNotNull(media?.appLabel, media?.artist).joinToString(" · ")
                            .ifBlank { "YouTube, TikTok or a direct media link" },
                            color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                    }
                }
                OutlinedTextField(
                    value = url, onValueChange = { url = it; feedback = ""; backendJob = null },
                    modifier = Modifier.fillMaxWidth(), singleLine = true,
                    placeholder = { Text("Paste or share a video link") },
                    label = { Text("Video link") },
                    trailingIcon = {
                        IconButton(onClick = {
                            val copied = readClipboard()
                            if (copied.isNotBlank()) { url = copied; feedback = "Link pasted from clipboard." }
                            else feedback = "No link found. Use Share → VELOZA from the video app."
                        }) { Icon(Icons.Outlined.ContentPaste, contentDescription = "Paste link") }
                    },
                    shape = RoundedCornerShape(14.dp)
                )
                if (resolution != null) {
                    Surface(color = PopupCard, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(resolution.providerName, color = Color.White, fontWeight = FontWeight.SemiBold)
                            Text(resolution.message, color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                } else {
                    Text("Use Share → VELOZA from the video app, or paste a link here.",
                        color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                }
                Button(
                    onClick = {
                        if (url.isBlank()) {
                            feedback = "Add a video link first."
                        } else if (resolution?.action == SourceAction.DIRECT_DOWNLOAD) {
                            feedback = onDownload(url)
                        } else if (resolution != null && resolution.action != SourceAction.INVALID_URL) {
                            scope.launch { loadBackendOptions(url) }
                        } else {
                            feedback = resolution?.message ?: "Check the link and try again."
                        }
                    },
                    enabled = resolution != null && resolution.action != SourceAction.INVALID_URL && !loading,
                    modifier = Modifier.fillMaxWidth().height(54.dp), shape = RoundedCornerShape(18.dp)
                ) {
                    Icon(Icons.Outlined.Download, contentDescription = null)
                    Spacer(Modifier.width(9.dp))
                    Text(if (loading) "Please wait..." else if (resolution?.action == SourceAction.DIRECT_DOWNLOAD) "Download Now" else "Find available formats")
                }
                backendJob?.takeIf { it.options.isNotEmpty() }?.let { job ->
                    Text("AVAILABLE FORMATS", color = PopupMuted, style = MaterialTheme.typography.labelSmall)
                    job.options.forEach { option ->
                        Surface(color = PopupCard, shape = RoundedCornerShape(13.dp), modifier = Modifier.fillMaxWidth()) {
                            Row(
                                Modifier.fillMaxWidth().padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(option.label, color = Color.White, fontWeight = FontWeight.SemiBold)
                                    Text(option.mimeType, color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                                }
                                Button(
                                    enabled = !loading,
                                    onClick = {
                                        scope.launch {
                                            loading = true
                                            feedback = "Preparing the selected download..."
                                            try {
                                                val downloadUrl = BackendApi.selectOption(job.jobId, option.id)
                                                DownloadEngine.enqueueProviderDownload(context, downloadUrl, option.mimeType)
                                                feedback = "Added to Android Downloads. Check notifications for progress."
                                            } catch (error: Exception) {
                                                feedback = error.message ?: "Could not prepare the download link."
                                            } finally {
                                                loading = false
                                            }
                                        }
                                    }
                                ) { Text("Select") }
                            }
                        }
                    }
                    Text("এটি backend TEST MODE-এর format তালিকা। আসল media download চালু করতে test media URL বা অনুমোদিত provider সংযোগ প্রয়োজন।",
                        color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                }
                backendJob?.takeIf { it.status == "awaiting_selection" }?.let { job ->
                    TextButton(
                        enabled = !loading,
                        onClick = {
                            scope.launch {
                                loading = true
                                try {
                                    feedback = "Job cancelled: ${BackendApi.cancelJob(job.jobId)}"
                                    backendJob = null
                                } catch (error: Exception) {
                                    feedback = error.message ?: "Could not cancel the job."
                                } finally {
                                    loading = false
                                }
                            }
                        }
                    ) { Text("Cancel job", color = PopupMuted) }
                }
                if (feedback.isNotBlank()) Text(feedback, color = PopupMuted, style = MaterialTheme.typography.bodySmall)
                TextButton(onClick = onClose, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                    Text("Close panel", color = PopupMuted)
                }
            }
        }
    }
}
