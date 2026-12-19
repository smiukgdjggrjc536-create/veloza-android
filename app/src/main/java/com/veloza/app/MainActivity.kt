package com.veloza.app

import android.content.Intent
import android.app.Activity
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.*
import kotlinx.coroutines.delay

private val Ink = Color(0xFF090711)
private val Panel = Color(0xFF171323)
private val Accent = Color(0xFFB45CFF)
private val Muted = Color(0xFFAAA4B8)

class MainActivity : ComponentActivity() {
    private var openCapture by mutableStateOf(false)\n    private var sharedLink by mutableStateOf<String?>(null)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        openCapture = intent?.getBooleanExtra(EXTRA_CAPTURE, false) == true
        setContent { VelozaTheme { VelozaApp(openCapture) { openCapture = false } } }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        openCapture = intent.getBooleanExtra(EXTRA_CAPTURE, false)
    }
    companion object { const val EXTRA_CAPTURE = "com.veloza.app.OPEN_CAPTURE_PANEL" }
}

@Composable
private fun VelozaTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = darkColorScheme(primary = Accent, onPrimary = Color.White, background = Ink, surface = Panel, onBackground = Color.White, onSurface = Color.White), content = content)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun VelozaApp(openCapture: Boolean, sharedLink: String?, onCaptureConsumed: () -> Unit, onSharedConsumed: () -> Unit) {
    val nav = rememberNavController()
    val activity = LocalContext.current as? Activity
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: "home"
    var splash by remember { mutableStateOf(true) }
    var exitDialog by remember { mutableStateOf(false) }
    var captureSheet by remember { mutableStateOf(false) }
    var quality by remember { mutableStateOf("Best available") }
    var audioOnly by remember { mutableStateOf(false) }\n    var incomingLink by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { delay(1250); splash = false }
    LaunchedEffect(openCapture) {
        if (openCapture) { splash = false; captureSheet = true; onCaptureConsumed() }
    }
    BackHandler(enabled = !splash) {
        when {
            captureSheet -> captureSheet = false
            route == "add" || route == "options" || route == "progress" -> nav.popBackStack()
            route != "home" -> nav.navigate("home") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) }
            else -> exitDialog = true
        }
    }
    if (exitDialog) AlertDialog(
        onDismissRequest = { exitDialog = false },
        title = { Text("Exit VELOZA?") },
        text = { Text("আপনি কি অ্যাপ থেকে বের হতে চান?") },
        confirmButton = { TextButton(onClick = { exitDialog = false; activity?.finish() }) { Text("বের হোন", color = Accent) } },
        dismissButton = { TextButton(onClick = { exitDialog = false }) { Text("থাকুন") } },
        containerColor = Panel
    )
    Scaffold(containerColor = Ink, bottomBar = {
        if (!splash) NavigationBar(containerColor = Panel) {
            NavigationBarItem(route == "home", { nav.navigate("home") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.Home, null) }, label = { Text("Home") })
            NavigationBarItem(route == "history", { nav.navigate("history") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.History, null) }, label = { Text("History") })
            NavigationBarItem(route == "settings", { nav.navigate("settings") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.Settings, null) }, label = { Text("Settings") })
        }
    }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            NavHost(nav, startDestination = "home") {
                composable("home") { HomeScreen({ nav.navigate("add") }, { captureSheet = true }) }
                composable("add") { AddScreen(incomingLink, { nav.popBackStack() }, { nav.navigate("options") }) }
                composable("options") { InfoScreen("Download options", "A source-specific, permitted resolver must confirm available formats before quality or audio options can be applied.", { nav.popBackStack() }, { nav.navigate("progress") }) }
                composable("progress") { InfoScreen("Link status", "No download has started. A supported provider integration is required.", { nav.popBackStack() }, { nav.navigate("history") }, "View history") }
                composable("history") { SimpleScreen("Your history", "Your saved items will appear here.") }
                composable("settings") { SimpleScreen("Settings", "Appearance\nDark theme\n\nStorage\nAndroid scoped storage\n\nAbout VELOZA\nVersion 0.2.0 · Native Android") }
            }
            AnimatedVisibility(splash, enter = fadeIn(), exit = fadeOut()) {
                Box(Modifier.fillMaxSize().background(Ink), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.size(104.dp).background(Accent, RoundedCornerShape(30.dp)), contentAlignment = Alignment.Center) { Text("V", fontSize = 68.sp, fontWeight = FontWeight.Black) }
                        Spacer(Modifier.height(18.dp))
                        Text("VELOZA", fontSize = 30.sp, letterSpacing = 5.sp, fontWeight = FontWeight.ExtraBold)
                        Text("DOWNLOAD  •  WATCH  •  ENJOY", color = Muted, style = MaterialTheme.typography.labelSmall)
                        Spacer(Modifier.height(24.dp))
                        CircularProgressIndicator(color = Accent, modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
                    }
                }
            }
        }
    }
    if (captureSheet) ModalBottomSheet(onDismissRequest = { captureSheet = false }, containerColor = Panel, contentColor = Color.White) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 22.dp).padding(bottom = 28.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.VideoLibrary, null, tint = Accent, modifier = Modifier.size(28.dp))
                Spacer(Modifier.width(10.dp))
                Column { Text("VELOZA Quick Capture", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold); Text("Quick Settings shortcut", color = Muted, style = MaterialTheme.typography.bodySmall) }
            }
            Spacer(Modifier.height(14.dp))
            Surface(color = Color(0xFF2A1C38), shape = RoundedCornerShape(14.dp)) {
                Text("Android সাধারণ অ্যাপকে TikTok বা YouTube-এর স্ক্রিনে চলা ভিডিও নিজে থেকে শনাক্ত করে তার আসল stream URL দেয় না। Share বা Paste দিয়ে লিংক আনুন; সাপোর্টেড সোর্স হলে পরের ধাপে format দেখানো যাবে।", Modifier.padding(14.dp), color = Color(0xFFF0E6FA))
            }
            Spacer(Modifier.height(16.dp))
            Text("VIDEO QUALITY", color = Muted, style = MaterialTheme.typography.labelMedium)
            listOf("Best available", "1080p", "720p", "480p", "360p").forEach { item ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(quality == item, { quality = item }, colors = RadioButtonDefaults.colors(selectedColor = Accent))
                    Text(item)
                }
            }
            HorizontalDivider(color = Color(0xFF393044))
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) { Text("Audio only"); Text("যেখানে provider সমর্থন করে", color = Muted, style = MaterialTheme.typography.bodySmall) }
                Switch(audioOnly, { audioOnly = it }, colors = SwitchDefaults.colors(checkedTrackColor = Accent))
            }
            Button(onClick = { captureSheet = false; nav.navigate("add") }, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) { Text("Paste / add link") }
        }
    }
}

@Composable
private fun Brand() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(38.dp).background(Accent, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) { Text("V", color = Color.White, fontWeight = FontWeight.Black) }
        Spacer(Modifier.width(10.dp)); Text("VELOZA", fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp, style = MaterialTheme.typography.titleLarge)
    }
}
@Composable
private fun Page(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().background(Ink).padding(22.dp), content = content)
}
@Composable
private fun HomeScreen(onAdd: () -> Unit, onQuick: () -> Unit) {
    Page {
        Brand(); Spacer(Modifier.height(32.dp))
        Text("Your media,", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("your library.", style = MaterialTheme.typography.headlineMedium, color = Accent, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(12.dp)); Text("Save supported media links in one calm, simple place.", color = Muted)
        Spacer(Modifier.height(24.dp))
        Surface(color = Panel, shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp)) {
                Text("READY WHEN YOU ARE", color = Muted, style = MaterialTheme.typography.labelMedium)
                Spacer(Modifier.height(10.dp)); Text("Add a media link", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                Text("Paste a URL to check whether a supported download is available.", color = Muted)
                Spacer(Modifier.height(16.dp)); Button(onAdd, Modifier.fillMaxWidth()) { Text("＋  Add link") }
                Spacer(Modifier.height(8.dp)); OutlinedButton(onQuick, Modifier.fillMaxWidth()) { Text("Quick Capture options") }
            }
        }
        Spacer(Modifier.height(22.dp)); Text("BUILT FOR CONTROL", color = Muted, style = MaterialTheme.typography.labelMedium)
        Spacer(Modifier.height(10.dp)); Text("01  Clear download status", fontWeight = FontWeight.SemiBold)
        Text("Know what is supported before proceeding.", color = Muted, style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(12.dp)); Text("02  Private by design", fontWeight = FontWeight.SemiBold)
        Text("No account or tracking required for this MVP.", color = Muted, style = MaterialTheme.typography.bodySmall)
    }
}
@Composable
private fun AddScreen(onBack: () -> Unit, onContinue: () -> Unit) {
    var url by remember { mutableStateOf("") }
    Page {
        TextButton(onBack) { Text("← Back") }; Spacer(Modifier.height(16.dp))
        Text("Add a link", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("Paste a public media URL to begin.", color = Muted); Spacer(Modifier.height(22.dp))
        OutlinedTextField(url, { url = it }, Modifier.fillMaxWidth(), label = { Text("Media URL") }, placeholder = { Text("https://…") }, singleLine = true)
        Spacer(Modifier.height(12.dp)); Text("DRM and access controls are never bypassed.", color = Muted, style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(20.dp)); Button(onContinue, Modifier.fillMaxWidth(), enabled = UrlValidator.isHttpUrl(url)) { Text("Check link") }
    }
}
@Composable
private fun InfoScreen(title: String, detail: String, onBack: () -> Unit, onNext: () -> Unit, next: String = "Continue") {
    Page {
        TextButton(onBack) { Text("← Back") }; Spacer(Modifier.height(18.dp))
        Text(title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(14.dp))
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) { Text(detail, Modifier.padding(18.dp), color = Muted) }
        Spacer(Modifier.height(20.dp)); Button(onNext, Modifier.fillMaxWidth()) { Text(next) }
    }
}
@Composable
private fun SimpleScreen(title: String, detail: String) {
    Page { Text(title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold); Spacer(Modifier.height(16.dp)); Text(detail, color = Muted) }
}
