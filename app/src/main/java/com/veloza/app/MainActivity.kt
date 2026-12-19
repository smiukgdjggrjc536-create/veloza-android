package com.veloza.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.*

private val Ink = Color(0xFF0B1017)
private val Panel = Color(0xFF151D28)
private val PanelAlt = Color(0xFF1C2735)
private val Accent = Color(0xFF9B8CFF)
private val Muted = Color(0xFF9AA8B8)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { VelozaTheme { VelozaApp() } }
    }
}

@Composable
private fun VelozaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Accent, onPrimary = Ink, background = Ink, surface = Panel,
            onBackground = Color(0xFFF4F6FA), onSurface = Color(0xFFF4F6FA),
            secondary = Color(0xFF72D6C2)
        ),
        content = content
    )
}

@Composable
private fun VelozaApp() {
    val nav = rememberNavController()
    val tabs = listOf("home", "history", "settings")
    Scaffold(
        containerColor = Ink,
        bottomBar = {
            NavigationBar(containerColor = Panel, contentColor = Muted) {
                val entry by nav.currentBackStackEntryAsState()
                val current = entry?.destination?.route
                NavigationBarItem(selected = current == "home", onClick = { nav.navigate("home") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.Home, null) }, label = { Text("Home") })
                NavigationBarItem(selected = current == "history", onClick = { nav.navigate("history") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.History, null) }, label = { Text("History") })
                NavigationBarItem(selected = current == "settings", onClick = { nav.navigate("settings") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.Settings, null) }, label = { Text("Settings") })
            }
        }
    ) { padding ->
        NavHost(navController = nav, startDestination = "home", modifier = Modifier.padding(padding)) {
            composable("home") { HomeScreen(onPasteFlow = { nav.navigate("add") }) }
            composable("add") { AddUrlScreen(onBack = { nav.popBackStack() }, onContinue = { nav.navigate("options") }) }
            composable("options") { OptionsScreen(onBack = { nav.popBackStack() }, onStart = { nav.navigate("progress") }) }
            composable("progress") { ProgressScreen(onDone = { nav.navigate("history") }) }
            composable("history") { HistoryScreen() }
            composable("settings") { SettingsScreen() }
        }
    }
}

@Composable
private fun Page(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxSize().background(Ink).padding(horizontal = 22.dp, vertical = 22.dp), content = content)
}

@Composable
private fun Brand() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(38.dp).background(Accent, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
            Text("V", color = Ink, fontWeight = FontWeight.Black)
        }
        Spacer(Modifier.width(10.dp))
        Text("VELOZA", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold, letterSpacing = 2.spCompat())
    }
}

private fun spCompat() = androidx.compose.ui.unit.TextUnit.Unspecified

@Composable
private fun HomeScreen(onPasteFlow: () -> Unit) {
    Page {
        Brand()
        Spacer(Modifier.height(34.dp))
        Text("Your media,", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("your library.", style = MaterialTheme.typography.headlineMedium, color = Accent, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(12.dp))
        Text("Save supported media links in one calm, simple place.", color = Muted)
        Spacer(Modifier.height(30.dp))
        Surface(color = Panel, shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp)) {
                Text("READY WHEN YOU ARE", color = Muted, style = MaterialTheme.typography.labelMedium)
                Spacer(Modifier.height(12.dp))
                Text("Add a media link", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                Text("Paste a URL to check whether a supported download is available.", color = Muted)
                Spacer(Modifier.height(20.dp))
                Button(onClick = onPasteFlow, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) {
                    Text("＋   Add link")
                }
            }
        }
        Spacer(Modifier.height(22.dp))
        Text("BUILT FOR CONTROL", color = Muted, style = MaterialTheme.typography.labelMedium)
        Spacer(Modifier.height(10.dp))
        FeatureRow("01", "Clear download status", "Know what is supported before proceeding.")
        FeatureRow("02", "Private by design", "No account or tracking required for this MVP.")
    }
}

@Composable
private fun FeatureRow(number: String, title: String, detail: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(number, color = Accent, fontWeight = FontWeight.Bold)
        Spacer(Modifier.width(14.dp))
        Column {
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(detail, color = Muted, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun AddUrlScreen(onBack: () -> Unit, onContinue: () -> Unit) {
    var url by remember { mutableStateOf("") }
    val valid = url.trim().let { it.startsWith("https://") || it.startsWith("http://") }
    Page {
        TextButton(onClick = onBack) { Text("← Back") }
        Spacer(Modifier.height(18.dp))
        Text("Add a link", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("Paste a public media URL to begin.", color = Muted)
        Spacer(Modifier.height(26.dp))
        OutlinedTextField(
            value = url, onValueChange = { url = it }, modifier = Modifier.fillMaxWidth(),
            label = { Text("Media URL") }, placeholder = { Text("https://…") },
            shape = RoundedCornerShape(16.dp), singleLine = true
        )
        Spacer(Modifier.height(12.dp))
        Text("Only publicly accessible, technically supported sources can be processed. DRM and access controls are never bypassed.", color = Muted, style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(22.dp))
        Button(onClick = onContinue, enabled = valid, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) { Text("Check link") }
    }
}

@Composable
private fun OptionsScreen(onBack: () -> Unit, onStart: () -> Unit) {
    Page {
        TextButton(onClick = onBack) { Text("← Back") }
        Spacer(Modifier.height(18.dp))
        Text("Download options", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(12.dp))
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp)) {
                Text("Source check required", color = Accent, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(8.dp))
                Text("This foundation build validates URL format only. A source-specific resolver must be added before real quality or format options can be offered.", color = Muted)
            }
        }
        Spacer(Modifier.height(20.dp))
        Button(onClick = onStart, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) { Text("Continue to status") }
    }
}

@Composable
private fun ProgressScreen(onDone: () -> Unit) {
    Page {
        Spacer(Modifier.height(44.dp))
        Text("Link status", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(18.dp))
        Surface(color = Panel, shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp)) {
                Text("Waiting for a supported source integration", color = Accent, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(8.dp))
                Text("No download has started. This MVP screen is a safe placeholder until a legal, supported provider is integrated.", color = Muted)
            }
        }
        Spacer(Modifier.height(22.dp))
        OutlinedButton(onClick = onDone, modifier = Modifier.fillMaxWidth()) { Text("View history") }
    }
}

@Composable
private fun HistoryScreen() {
    Page {
        Text("Your history", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(10.dp))
        Text("Completed and queued items will appear here.", color = Muted)
        Spacer(Modifier.height(24.dp))
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Icon(Icons.Outlined.History, null, tint = Accent, modifier = Modifier.size(32.dp))
                Spacer(Modifier.height(10.dp))
                Text("Nothing here yet", fontWeight = FontWeight.SemiBold)
                Text("Your saved items will show up here.", color = Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
private fun SettingsScreen() {
    Page {
        Text("Settings", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(18.dp))
        SettingItem("Appearance", "Dark theme · system controls coming later")
        SettingItem("Storage", "Downloads will be saved with Android's scoped storage")
        SettingItem("About VELOZA", "Version 0.1.0 · Native Android")
        Spacer(Modifier.height(18.dp))
        Text("VELOZA does not bypass DRM, paywalls, or platform access restrictions.", color = Muted, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun SettingItem(title: String, detail: String) {
    Surface(color = Panel, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp)) {
        Column(Modifier.padding(16.dp)) {
            Text(title, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(4.dp))
            Text(detail, color = Muted, style = MaterialTheme.typography.bodySmall)
        }
    }
}
