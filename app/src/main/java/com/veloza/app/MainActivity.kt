package com.veloza.app

import android.app.Activity
import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Download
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
import androidx.compose.ui.unit.sp
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.*
import kotlinx.coroutines.delay

private val Ink = Color(0xFF090A10)
private val Panel = Color(0xFF151821)
private val Raised = Color(0xFF202633)
private val Accent = Color(0xFF4D91FF)
private val Muted = Color(0xFF9AA5B5)

class MainActivity : ComponentActivity() {
    private var sharedText by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: android.os.Bundle?) {
        super.onCreate(savedInstanceState)
        sharedText = readSharedText(intent)
        setContent { VelozaTheme { VelozaRoot(sharedText) { sharedText = null } } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        sharedText = readSharedText(intent)
    }

    private fun readSharedText(intent: Intent?): String? =
        intent?.takeIf { it.action == Intent.ACTION_SEND }
            ?.getStringExtra(Intent.EXTRA_TEXT)?.trim()?.takeIf { it.isNotBlank() }
}

@Composable
private fun VelozaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Accent, onPrimary = Color.White, background = Ink,
            surface = Panel, onBackground = Color.White, onSurface = Color.White
        ),
        content = content
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun VelozaRoot(sharedText: String?, onSharedConsumed: () -> Unit) {
    val nav = rememberNavController()
    val context = androidx.compose.ui.platform.LocalContext.current
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: "home"
    var splash by remember { mutableStateOf(true) }
    var exitDialog by remember { mutableStateOf(false) }
    var incoming by remember { mutableStateOf("") }
    var showShareSheet by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { delay(1050); splash = false }
    LaunchedEffect(sharedText) {
        if (!sharedText.isNullOrBlank()) {
            incoming = sharedText
            splash = false
            showShareSheet = true
            onSharedConsumed()
        }
    }

    BackHandler(enabled = !splash) {
        if (showShareSheet) showShareSheet = false
        else if (route != "home") nav.navigate("home") {
            launchSingleTop = true
            popUpTo(nav.graph.findStartDestination().id)
        } else exitDialog = true
    }

    if (exitDialog) AlertDialog(
        onDismissRequest = { exitDialog = false },
        title = { Text("Exit VELOZA?") },
        text = { Text("Are you sure you want to close the app?") },
        confirmButton = {
            TextButton(onClick = { exitDialog = false; (context as? Activity)?.finish() }) {
                Text("Exit")
            }
        },
        dismissButton = { TextButton(onClick = { exitDialog = false }) { Text("Stay") } },
        containerColor = Panel
    )

    Scaffold(
        containerColor = Ink,
        bottomBar = {
            if (!splash) NavigationBar(containerColor = Panel) {
                NavigationBarItem(selected = route == "home", onClick = { nav.navigate("home") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.Home, null) }, label = { Text("Home") })
                NavigationBarItem(selected = route == "history", onClick = { nav.navigate("history") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.History, null) }, label = { Text("History") })
                NavigationBarItem(selected = route == "settings", onClick = { nav.navigate("settings") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } }, icon = { Icon(Icons.Outlined.Settings, null) }, label = { Text("Settings") })
            }
        }
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            NavHost(nav, startDestination = "home") {
                composable("home") { HomeScreen(onShareHelp = { showShareSheet = true }) }
                composable("history") { EmptyScreen("Your downloads", "Completed downloads will appear here.") }
                composable("settings") { SettingsScreen() }
            }
            AnimatedVisibility(
                visible = splash,
                enter = fadeIn(tween(180)) + scaleIn(initialScale = 0.94f, animationSpec = tween(480, easing = FastOutSlowInEasing)),
                exit = fadeOut(tween(240))
            ) {
                Box(Modifier.fillMaxSize().background(Ink), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.size(94.dp).background(Accent, RoundedCornerShape(28.dp)), contentAlignment = Alignment.Center) {
                            Text("V", color = Color.White, fontSize = 64.sp, fontWeight = FontWeight.Black)
                        }
                        Spacer(Modifier.height(18.dp))
                        Text("VELOZA", fontSize = 29.sp, letterSpacing = 5.sp, fontWeight = FontWeight.ExtraBold)
                        Spacer(Modifier.height(6.dp))
                        Text("YOUR MEDIA. YOUR WAY.", color = Muted, style = MaterialTheme.typography.labelSmall, letterSpacing = 1.8.sp)
                    }
                }
            }
        }
    }

    if (showShareSheet) {
        ModalBottomSheet(
            onDismissRequest = { showShareSheet = false },
            containerColor = Panel,
            contentColor = Color.White,
            dragHandle = { BottomSheetDefaults.DragHandle(color = Muted) }
        ) {
            SharedMediaPanel(
                sharedText = incoming,
                onClose = { showShareSheet = false }
            )
        }
    }
}

@Composable
private fun BrandHeader() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(42.dp).background(Accent, RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
            Text("V", color = Color.White, fontSize = 27.sp, fontWeight = FontWeight.Black)
        }
        Spacer(Modifier.width(12.dp))
        Column {
            Text("VELOZA", fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp, style = MaterialTheme.typography.titleLarge)
            Text("MEDIA COMPANION", color = Muted, style = MaterialTheme.typography.labelSmall, letterSpacing = 1.2.sp)
        }
    }
}

@Composable
private fun HomeScreen(onShareHelp: () -> Unit) {
    Column(
        Modifier.fillMaxSize().background(Ink).padding(horizontal = 22.dp, vertical = 26.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        BrandHeader()
        Spacer(Modifier.height(12.dp))
        Text("Everything you want to keep.", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("Share a supported media link to VELOZA to view available actions.", color = Muted)
        Surface(color = Panel, shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Download, null, tint = Accent, modifier = Modifier.size(25.dp))
                    Spacer(Modifier.width(10.dp))
                    Text("Quick share", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                }
                Text("Open a video in YouTube or TikTok, tap Share, then choose VELOZA.", color = Muted)
                Button(onClick = onShareHelp, modifier = Modifier.fillMaxWidth().height(52.dp), shape = RoundedCornerShape(16.dp)) {
                    Text("How it works")
                }
            }
        }
        Surface(color = Raised, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(17.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                Text("MADE TO FEEL SIMPLE", color = Accent, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                Text("A clean space for your supported media links.", fontWeight = FontWeight.Medium)
                Text("No account required.", color = Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
        Spacer(Modifier.weight(1f))
        Text("VELOZA  •  VERSION 0.7.0", color = Muted, style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun SharedMediaPanel(sharedText: String, onClose: () -> Unit) {
    val host = remember(sharedText) {
        runCatching { java.net.URI(sharedText).host?.lowercase().orEmpty() }.getOrDefault("")
    }
    val source = when {
        host == "youtube.com" || host.endsWith(".youtube.com") || host == "youtu.be" -> "YouTube"
        host == "tiktok.com" || host.endsWith(".tiktok.com") -> "TikTok"
        sharedText.isBlank() -> "Shared media"
        else -> "Media link"
    }
    var selectedTab by remember { mutableStateOf("Video") }
    var selectedQuality by remember { mutableStateOf("720p") }
    val options = if (selectedTab == "Audio") listOf("High · 320 kbps", "Standard · 128 kbps") else listOf("1080p · Full HD", "720p · HD", "480p · SD", "360p · SD")
    Column(
        Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Download options", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(source, color = Muted, style = MaterialTheme.typography.bodySmall)
            }
            TextButton(onClick = onClose) { Text("Close") }
        }
        Surface(color = Raised, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(13.dp)) {
                Box(Modifier.size(58.dp).background(Panel, RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.Download, null, tint = Accent, modifier = Modifier.size(28.dp))
                }
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Shared media", fontWeight = FontWeight.SemiBold)
                    Text("Choose a format and quality", color = Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(Raised, RoundedCornerShape(14.dp)).padding(4.dp)) {
            listOf("Video", "Audio").forEach { tab ->
                val selected = selectedTab == tab
                Surface(
                    onClick = { selectedTab = tab; selectedQuality = if (tab == "Audio") "High · 320 kbps" else "720p" },
                    color = if (selected) Accent else Color.Transparent,
                    shape = RoundedCornerShape(11.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Box(Modifier.padding(vertical = 11.dp), contentAlignment = Alignment.Center) {
                        Text(tab, color = Color.White, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
        Text(if (selectedTab == "Video") "VIDEO QUALITY" else "AUDIO QUALITY", color = Muted, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
        options.forEach { option ->
            val selected = selectedQuality == option
            Surface(
                onClick = { selectedQuality = option },
                color = if (selected) Color(0xFF1C2B43) else Raised,
                shape = RoundedCornerShape(14.dp),
                border = if (selected) androidx.compose.foundation.BorderStroke(1.dp, Accent) else null,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(Modifier.padding(horizontal = 15.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(option, fontWeight = FontWeight.SemiBold)
                        Text(if (selectedTab == "Video") "Demo selection" else "Demo selection", color = Muted, style = MaterialTheme.typography.labelSmall)
                    }
                    RadioButton(selected = selected, onClick = { selectedQuality = option }, colors = RadioButtonDefaults.colors(selectedColor = Accent))
                }
            }
        }
        Text(
            "Preview mode — real download options will appear when your download service is connected.",
            color = Muted, style = MaterialTheme.typography.bodySmall
        )
        Button(
            onClick = {},
            enabled = false,
            modifier = Modifier.fillMaxWidth().height(54.dp),
            shape = RoundedCornerShape(16.dp)
        ) {
            Text("Download unavailable in preview")
        }
    }
}

@Composable
private fun EmptyScreen(title: String, detail: String) {
    Column(Modifier.fillMaxSize().background(Ink).padding(22.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        BrandHeader()
        Spacer(Modifier.height(14.dp))
        Text(title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Surface(color = Panel, shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Icon(Icons.Outlined.History, null, tint = Muted, modifier = Modifier.size(36.dp))
                Text(detail, color = Muted)
            }
        }
    }
}

@Composable
private fun SettingsScreen() {
    Column(Modifier.fillMaxSize().background(Ink).padding(22.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        BrandHeader()
        Spacer(Modifier.height(12.dp))
        Text("Settings", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Downloads", fontWeight = FontWeight.SemiBold)
                Text("Downloads are saved to your device using Android Download Manager.", color = Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Appearance", fontWeight = FontWeight.SemiBold)
                Text("Dark theme · Native Android", color = Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("About VELOZA", fontWeight = FontWeight.SemiBold)
                Text("Version 0.7.0", color = Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
