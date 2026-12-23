package com.veloza.app

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.SmartToy
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

private val EnginePanel = Color(0xFF171323)
private val EngineMuted = Color(0xFFAAA4B8)
private val EngineAccent = Color(0xFFB45CFF)

@Composable
fun DownloadEngineConfigScreen() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var serverInput by remember { mutableStateOf(BackendApi.baseUrl()) }
    var apiKeyInput by remember { mutableStateOf(BackendApi.apiKey()) }
    var feedback by remember { mutableStateOf("") }
    var connectionState by remember { mutableStateOf("Not checked") }
    var isChecking by remember { mutableStateOf(false) }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(horizontal = 22.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text("Download Engine", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("Backend connection and integration settings", color = EngineMuted, style = MaterialTheme.typography.bodySmall)

        ConfigCard("01 · App ↔ Backend Connection", "Connect VELOZA to the Cloudflare Worker API. The API key is stored in app-private preferences and sent only over HTTPS.") {
            OutlinedTextField(
                value = serverInput,
                onValueChange = { serverInput = it; feedback = ""; connectionState = "Not checked" },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Backend Base URL") },
                placeholder = { Text("https://your-worker.example.workers.dev") }
            )
            OutlinedTextField(
                value = apiKeyInput,
                onValueChange = { apiKeyInput = it; feedback = ""; connectionState = "Not checked" },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                label = { Text("VELOZA API Key") },
                placeholder = { Text("Enter the key configured on your backend") }
            )
            Button(onClick = {
                runCatching {
                    BackendApi.setBaseUrl(context, serverInput)
                    BackendApi.setApiKey(context, apiKeyInput)
                }.onSuccess {
                    feedback = "Backend settings saved on this device."
                    connectionState = "Not checked"
                }.onFailure {
                    feedback = it.message ?: "Settings could not be saved."
                }
            }, modifier = Modifier.fillMaxWidth()) { Text("Save Backend Configuration") }

            OutlinedButton(
                onClick = {
                    isChecking = true
                    connectionState = "Connecting…"
                    scope.launch {
                        try {
                            val result = BackendApi.checkConnection()
                            val providers = result.optJSONArray("providers")
                            val tiktokReady = (0 until (providers?.length() ?: 0)).any { i ->
                                providers?.optJSONObject(i)?.let { it.optString("source") == "tiktok" && it.optBoolean("enabled") } == true
                            }
                            connectionState = if (tiktokReady) "Connected · TikTok provider available" else "Connected · No active TikTok provider"
                            feedback = "Backend API responded successfully."
                        } catch (error: Exception) {
                            connectionState = "Connection failed"
                            feedback = error.message ?: "The backend could not be reached."
                        } finally {
                            isChecking = false
                        }
                    }
                },
                enabled = !isChecking,
                modifier = Modifier.fillMaxWidth()
            ) { Text(if (isChecking) "Checking…" else "Test Backend Connection") }
            StatusLine("Connection", connectionState)
            if (feedback.isNotBlank()) Text(feedback, color = EngineMuted, style = MaterialTheme.typography.bodySmall)
            Text(
                "The same API key must be configured as the Cloudflare Worker Secret VELOZA_APP_API_KEY. A key stored in a distributed APK is not a strong secret; use it as an integration check, not as the only abuse protection.",
                color = EngineMuted,
                style = MaterialTheme.typography.bodySmall
            )
        }

        ConfigCard("02 · TikTok Download Providers", "Provider APIs are managed centrally from the VELOZA Admin Panel. Add an API endpoint, response mapping, CDN hosts and priority there. No provider website URL is treated as a working API.") {
            StatusLine("Provider management", "Admin Panel")
            StatusLine("Provider routing", "Dynamic · Priority based")
            StatusLine("Failover", "Next enabled provider")
            StatusLine("Download options", "Real API response only")
            StatusLine("No-watermark formats", "Only when the selected API actually supports them")
        }

        ConfigCard("03 · YouTube Integration", "YouTube is reserved for a future approved integration and is not enabled in this build.") {
            StatusLine("Provider status", "Deferred")
            StatusLine("Download options", "Unavailable")
        }

        ConfigCard("04 · Gemini Assistant", "Gemini credentials remain server-managed and are not stored in the Android application.") {
            StatusLine("Credential location", "Cloudflare Worker Secret")
            StatusLine("Configuration", "Separate from download providers")
        }
        Text("Download speed: -- · Real transfer speed appears only when the Android download engine reports measured data.", color = EngineMuted, style = MaterialTheme.typography.labelSmall)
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
