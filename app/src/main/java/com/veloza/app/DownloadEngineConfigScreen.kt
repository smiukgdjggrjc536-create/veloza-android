package com.veloza.app

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.SmartToy
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.net.URI

private val EnginePanel = Color(0xFF171323)
private val EngineMuted = Color(0xFFAAA4B8)
private val EngineAccent = Color(0xFFB45CFF)

// Configuration-only models: credentials stay server-side and measured speed is supplied by a real engine.
data class DownloadEngineConnectionConfig(
    val serverBaseUrl: String,
    val configured: Boolean = serverBaseUrl.startsWith("https://")
)

enum class DownloadSpeedUnit { KB_PER_SECOND, MB_PER_SECOND }

data class DownloadSpeedConfiguration(
    val displayUnit: DownloadSpeedUnit = DownloadSpeedUnit.KB_PER_SECOND,
    val showWhenMeasured: Boolean = true
)

private object ProviderConfigStore {
    private const val PREFS = "veloza_provider_config"
    private const val KEY_TIKTOK_URLS = "tiktok_provider_urls"

    fun load(context: Context): List<String> =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getStringSet(KEY_TIKTOK_URLS, emptySet())
            ?.toList()?.sorted().orEmpty()

    fun save(context: Context, urls: Set<String>) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putStringSet(KEY_TIKTOK_URLS, urls.toSet()).apply()
    }
}

@Composable
fun DownloadEngineConfigScreen() {
    val context = LocalContext.current
    var providerUrls by remember { mutableStateOf(ProviderConfigStore.load(context)) }
    var providerInput by remember { mutableStateOf("") }
    var providerFeedback by remember { mutableStateOf("") }
    var serverInput by remember { mutableStateOf(BackendApi.baseUrl()) }
    var serverFeedback by remember { mutableStateOf("") }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(horizontal = 22.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text("Download Engine", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("API Configuration Center · integration readiness", color = EngineMuted, style = MaterialTheme.typography.bodySmall)

        ConfigCard("01 · App ↔ Download Engine", "Server configuration is kept separate from download UI. No API key is stored in the APK or requested here.") {
            OutlinedTextField(
                value = serverInput,
                onValueChange = { serverInput = it; serverFeedback = "" },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Download Engine Server URL") },
                placeholder = { Text("https://your-worker.example.workers.dev") }
            )
            Button(onClick = {
                runCatching { BackendApi.setBaseUrl(context, serverInput) }
                    .onSuccess { serverFeedback = "Server URL নিরাপদভাবে এই ডিভাইসে সংরক্ষিত হয়েছে। Live connection এখনো পরীক্ষা করা হয়নি।" }
                    .onFailure { serverFeedback = it.message ?: "Server URL সংরক্ষণ করা যায়নি।" }
            }, modifier = Modifier.fillMaxWidth()) { Text("Save Server Configuration") }
            if (serverFeedback.isNotBlank()) Text(serverFeedback, color = EngineMuted, style = MaterialTheme.typography.bodySmall)
            StatusLine("Connection status", "Not verified")
            StatusLine("Credentials", "Server-side only")
            Text("API keys are never entered into this app. Production secrets belong in Cloudflare Worker Secrets. Local app testing remains independent of backend availability.", color = EngineMuted, style = MaterialTheme.typography.bodySmall)
        }

        ConfigCard("02 · TikTok Provider Configuration", "Add multiple provider website URLs. VELOZA derives the host and displays a validation summary; saving a URL does not prove that the site exposes a usable or permitted API.") {
            OutlinedTextField(
                value = providerInput,
                onValueChange = { providerInput = it; providerFeedback = "" },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Provider Website Link") },
                placeholder = { Text("https://provider.example") }
            )
            Button(
                onClick = {
                    val normalized = providerInput.trim().removeSuffix("/")
                    val parsed = runCatching { URI(normalized) }.getOrNull()
                    if (parsed?.scheme != "https" || parsed.host.isNullOrBlank() || parsed.userInfo != null) {
                        providerFeedback = "একটি বৈধ HTTPS provider website link দিন।"
                    } else if (providerUrls.any { it.equals(normalized, ignoreCase = true) }) {
                        providerFeedback = "এই Provider URL আগে থেকেই যোগ করা আছে।"
                    } else {
                        providerUrls = (providerUrls + normalized).sorted()
                        ProviderConfigStore.save(context, providerUrls.toSet())
                        providerInput = ""
                        providerFeedback = "Provider URL সংরক্ষিত হয়েছে। Adapter এখনো যাচাই হয়নি।"
                    }
                },
                modifier = Modifier.fillMaxWidth()
            ) { Text("Add Provider") }
            if (providerFeedback.isNotBlank()) Text(providerFeedback, color = EngineMuted, style = MaterialTheme.typography.bodySmall)
            if (providerUrls.isEmpty()) {
                Text("এখনো কোনো TikTok Provider URL যোগ করা হয়নি।", color = EngineMuted, style = MaterialTheme.typography.bodySmall)
            } else {
                providerUrls.forEach { url ->
                    val host = runCatching { URI(url).host.orEmpty() }.getOrDefault("")
                    Surface(color = Color(0xFF211A30), shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(host, fontWeight = FontWeight.SemiBold)
                            Text(url, color = EngineMuted, style = MaterialTheme.typography.bodySmall)
                            StatusLine("HTTPS validation", "Passed")
                            StatusLine("Processing adapter", "Not verified")
                            StatusLine("Live API / download", "Not connected")
                            TextButton(onClick = {
                                providerUrls = providerUrls.filterNot { it == url }
                                ProviderConfigStore.save(context, providerUrls.toSet())
                            }) { Text("Remove provider") }
                        }
                    }
                }
            }
            Text("Automatic host detection and this summary are local configuration checks only. No provider API is called, and no download success is simulated.", color = EngineMuted, style = MaterialTheme.typography.bodySmall)
        }

        ConfigCard("03 · YouTube Provider Configuration", "Reserved for a future approved integration. No provider credentials, download endpoint, or simulated capability is added at this stage.") {
            StatusLine("Configuration structure", "Reserved")
            StatusLine("Provider connection", "Not configured")
        }

        ConfigCard("04 · Gemini AI Personal Assistant", "AI configuration remains server-managed. No Gemini key field is exposed in the application.") {
            StatusLine("Credential location", "Backend secret")
            StatusLine("Live assistant status", "Not checked on this screen")
            Text("Existing assistant/backend configuration is not modified by this page.", color = EngineMuted, style = MaterialTheme.typography.bodySmall)
        }
        Text("Download speed: -- · Real transfer speed will appear only when a download engine reports measured progress.", color = EngineMuted, style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun ConfigCard(title: String, description: String, content: @Composable ColumnScope.() -> Unit) {
    Surface(color = EnginePanel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(description, color = EngineMuted, style = MaterialTheme.typography.bodySmall)
            content()
        }
    }
}

@Composable
private fun StatusLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = EngineMuted, style = MaterialTheme.typography.bodySmall)
        Text(value, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
    }
}
