package com.veloza.app

import android.app.Activity
import android.content.Intent
import android.content.Context
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Download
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
private val PanelRaised = Color(0xFF211A30)
private val Accent = Color(0xFFB45CFF)
private val Muted = Color(0xFFAAA4B8)

class MainActivity : ComponentActivity() {
    private var openCapture by mutableStateOf(false)
    private var sharedLink by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: android.os.Bundle?) {
        super.onCreate(savedInstanceState)
        BackendApi.initialize(applicationContext)
        consumeIntent(intent)
        setContent {
            VelozaTheme {
                VelozaApp(
                    openCapture = openCapture,
                    sharedLink = sharedLink,
                    onCaptureConsumed = { openCapture = false },
                    onSharedConsumed = { sharedLink = null }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        consumeIntent(intent)
    }

    private fun consumeIntent(intent: Intent?) {
        openCapture = intent?.getBooleanExtra(EXTRA_CAPTURE, false) == true
        sharedLink = intent?.takeIf { it.action == Intent.ACTION_SEND }
            ?.getStringExtra(Intent.EXTRA_TEXT)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
    }

    companion object {
        const val EXTRA_CAPTURE = "com.veloza.app.OPEN_CAPTURE_PANEL"
    }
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
private fun VelozaApp(
    openCapture: Boolean,
    sharedLink: String?,
    onCaptureConsumed: () -> Unit,
    onSharedConsumed: () -> Unit
) {
    val nav = rememberNavController()
    val context = LocalContext.current
    val activity = context as? Activity
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: "home"
    var splash by remember { mutableStateOf(true) }
    var exitDialog by remember { mutableStateOf(false) }
    var captureSheet by remember { mutableStateOf(false) }
    var incomingLink by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        delay(1150)
        splash = false
    }
    LaunchedEffect(openCapture) {
        if (openCapture) {
            splash = false
            captureSheet = true
            onCaptureConsumed()
        }
    }
    LaunchedEffect(sharedLink) {
        if (!sharedLink.isNullOrBlank()) {
            incomingLink = sharedLink
            splash = false
            captureSheet = true
            onSharedConsumed()
        }
    }

    BackHandler(enabled = !splash) {
        when {
            captureSheet -> captureSheet = false
            route == "add" -> nav.popBackStack()
            route != "home" -> nav.navigate("home") {
                launchSingleTop = true
                popUpTo(nav.graph.findStartDestination().id)
            }
            else -> exitDialog = true
        }
    }

    if (exitDialog) {
        AlertDialog(
            onDismissRequest = { exitDialog = false },
            title = { Text("Exit VELOZA?") },
            text = { Text("আপনি কি অ্যাপ থেকে বের হতে চান?") },
            confirmButton = {
                TextButton(onClick = { exitDialog = false; activity?.finish() }) {
                    Text("বের হোন", color = Accent)
                }
            },
            dismissButton = { TextButton(onClick = { exitDialog = false }) { Text("থাকুন") } },
            containerColor = Panel
        )
    }

    Scaffold(
        containerColor = Ink,
        bottomBar = {
            if (!splash) NavigationBar(containerColor = Panel) {
                NavigationBarItem(
                    selected = route == "home",
                    onClick = { nav.navigate("home") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } },
                    icon = { Icon(Icons.Outlined.Home, null) }, label = { Text("Home") }
                )
                NavigationBarItem(
                    selected = route == "history",
                    onClick = { nav.navigate("history") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } },
                    icon = { Icon(Icons.Outlined.History, null) }, label = { Text("History") }
                )
                NavigationBarItem(
                    selected = route == "engine",
                    onClick = { nav.navigate("engine") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } },
                    icon = { Icon(Icons.Outlined.Download, null) }, label = { Text("Engine") }
                )
                NavigationBarItem(
                    selected = route == "settings",
                    onClick = { nav.navigate("settings") { launchSingleTop = true; popUpTo(nav.graph.findStartDestination().id) } },
                    icon = { Icon(Icons.Outlined.Settings, null) }, label = { Text("Settings") }
                )
            }
        }
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            NavHost(navController = nav, startDestination = "home") {
                composable("home") {
                    HomeScreen(
                        onAdd = { nav.navigate("add") },
                        onQuick = { captureSheet = true }
                    )
                }
                composable("add") {
                    AddScreen(
                        initialUrl = incomingLink,
                        onBack = { nav.popBackStack() }
                    )
                }
                composable("status") {
                    InfoScreen(
                        title = "Source check",
                        detail = "লিংকটি যাচাই করার জন্য একটি অনুমোদিত source adapter প্রয়োজন। এই build-এ কোনো ভুয়া format বা download status দেখানো হবে না।",
                        onBack = { nav.popBackStack() }
                    )
                }
                composable("history") {
                    SimpleScreen("Your history", "এখনো কোনো ডাউনলোড রেকর্ড নেই। সমর্থিত ডাউনলোড ইঞ্জিন যুক্ত হলে এখানে সম্পূর্ণ ইতিহাস দেখা যাবে।")
                }
                composable("engine") { DownloadEngineConfigScreen() }
                composable("settings") { SettingsScreen() }
            }

            AnimatedVisibility(
                visible = splash,
                enter = fadeIn(tween(220)),
                exit = fadeOut(tween(260))
            ) {
                Box(Modifier.fillMaxSize().background(Ink), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(
                            Modifier.size(104.dp).background(Accent, RoundedCornerShape(30.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("V", fontSize = 68.sp, fontWeight = FontWeight.Black)
                        }
                        Spacer(Modifier.height(18.dp))
                        Text("VELOZA", fontSize = 30.sp, letterSpacing = 5.sp, fontWeight = FontWeight.ExtraBold)
                        Text("YOUR MEDIA, ORGANIZED", color = Muted, style = MaterialTheme.typography.labelSmall)
                        Spacer(Modifier.height(24.dp))
                        CircularProgressIndicator(color = Accent, modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
                    }
                }
            }
        }
    }

    if (captureSheet) {
        ModalBottomSheet(
            onDismissRequest = { captureSheet = false },
            containerColor = Panel,
            contentColor = Color.White,
            dragHandle = { BottomSheetDefaults.DragHandle(color = Muted) }
        ) {
            QuickCaptureSheet(
                initialLink = incomingLink,
                onAddLink = { link ->
                    incomingLink = link
                    captureSheet = false
                    nav.navigate("add")
                }
            )
        }
    }
}

private fun hasNotificationAccess(context: Context): Boolean {
    val enabledListeners = Settings.Secure.getString(
        context.contentResolver,
        "enabled_notification_listeners"
    ) ?: return false

    return enabledListeners.split(':').any { component ->
        component.startsWith(context.packageName + "/")
    }
}

@Composable
private fun QuickCaptureSheet(initialLink: String, onAddLink: (String) -> Unit) {
    val context = LocalContext.current
    val media by ActiveMediaStore.snapshot
    var link by remember(initialLink) { mutableStateOf(initialLink) }
    var downloadFeedback by remember { mutableStateOf("") }
    val resolution = remember(link) { com.veloza.app.source.SourceResolver().resolve(link) }
    val directMedia = resolution.action == com.veloza.app.source.SourceAction.DIRECT_DOWNLOAD
    var accessGranted by remember { mutableStateOf(hasNotificationAccess(context)) }
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) accessGranted = hasNotificationAccess(context)
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    Column(
        Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 22.dp).padding(bottom = 28.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(46.dp).background(PanelRaised, RoundedCornerShape(15.dp)), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.VideoLibrary, null, tint = Accent, modifier = Modifier.size(26.dp))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("Smart Capture", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("One tap · media-aware", color = Muted, style = MaterialTheme.typography.bodySmall)
            }
            Icon(Icons.Outlined.Download, null, tint = Accent)
        }
        Spacer(Modifier.height(18.dp))

        Surface(color = PanelRaised, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("ACTIVE MEDIA", color = Muted, style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f))
                    Surface(color = if (media != null) Color(0xFF174A37) else Color(0xFF3A3045), shape = RoundedCornerShape(50)) {
                        Text(
                            if (media != null) "DETECTED" else "NOT EXPOSED",
                            color = if (media != null) Color(0xFF8CE6B8) else Muted,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                if (media != null) {
                    Text(media!!.title.ifBlank { "Untitled media" }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Text(listOfNotNull(media!!.artist, media!!.appLabel).joinToString(" · "), color = Muted, style = MaterialTheme.typography.bodySmall)
                    if (media!!.isPlaying) Text("Playing now", color = Color(0xFF8CE6B8), style = MaterialTheme.typography.labelSmall)
                } else {
                    Text("এই প্লেয়ার MediaSession তথ্য প্রকাশ করেনি।", fontWeight = FontWeight.Medium)
                    Text("TikTok-এর কিছু ভিডিওতে এটি স্বাভাবিক। Share → VELOZA ব্যবহার করুন; শুধু Notification Access দিয়ে ভিডিওর আসল URL পাওয়া যায় না।",
                        color = Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        OutlinedTextField(
            value = link,
            onValueChange = { link = it; downloadFeedback = "" },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            label = { Text("Media link") },
            placeholder = { Text("TikTok / YouTube / direct file URL") },
            shape = RoundedCornerShape(14.dp)
        )

        if (link.isNotBlank()) {
            Spacer(Modifier.height(10.dp))
            Surface(color = PanelRaised, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp)) {
                    Text(
                        if (directMedia) "DIRECT MEDIA FILE DETECTED" else "${resolution.providerName.uppercase()} LINK DETECTED",
                        color = if (directMedia) Color(0xFF8CE6B8) else Muted,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(5.dp))
                    Text(resolution.message, color = Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        if (!accessGranted) {
            Text("Media title detection is optional", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            Text("Notification Access ছাড়া Share link ও supported direct file ব্যবহার করা যায়।", color = Muted, style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(8.dp))
            OutlinedButton(
                onClick = { context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) },
                modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
            ) { Text("Open notification access settings") }
        }

        if (directMedia) {
            Spacer(Modifier.height(10.dp))
            Button(
                onClick = {
                    downloadFeedback = runCatching {
                        val id = DownloadEngine.enqueue(context, resolution.directMediaUrl ?: link)
                        "ডাউনলোড শুরু হয়েছে। Notification-এ অগ্রগতি দেখুন। (ID: $id)"
                    }.getOrElse { it.message ?: "ডাউনলোড শুরু করা যায়নি।" }
                },
                modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
            ) { Text("Download Now") }
        } else {
            Spacer(Modifier.height(10.dp))
            Button(
                onClick = { onAddLink(link) },
                enabled = link.isNotBlank() && resolution.action != com.veloza.app.source.SourceAction.INVALID_URL,
                modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
            ) { Text(if (link.isBlank()) "Paste or share a media link" else "View link details") }
        }
        if (downloadFeedback.isNotBlank()) {
            Spacer(Modifier.height(8.dp))
            Text(downloadFeedback, color = Muted, style = MaterialTheme.typography.bodySmall)
        }
        Spacer(Modifier.height(8.dp))
        Text(
            "Quick Capture অন্য অ্যাপের private stream বা অপ্রকাশিত ভিডিও URL পড়তে পারে না। শুধু অনুমোদিত ও সমর্থিত ফাইল ডাউনলোড করা যাবে।",
            color = Muted, style = MaterialTheme.typography.labelSmall
        )
    }
}

@Composable
private fun Brand() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(40.dp).background(Accent, RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
            Text("V", color = Color.White, fontWeight = FontWeight.Black, fontSize = 23.sp)
        }
        Spacer(Modifier.width(10.dp))
        Text("VELOZA", fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp, style = MaterialTheme.typography.titleLarge)
    }
}

@Composable
private fun Page(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().background(Ink).padding(22.dp), content = content)
}

@Composable
private fun HomeScreen(onAdd: () -> Unit, onQuick: () -> Unit) {
    Page {
        Brand()
        Spacer(Modifier.height(34.dp))
        Text("Your media,", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("your library.", style = MaterialTheme.typography.headlineMedium, color = Accent, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(10.dp))
        Text("A smarter way to capture and organize supported media.", color = Muted)
        Spacer(Modifier.height(24.dp))
        Surface(color = Panel, shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp)) {
                Text("READY WHEN YOU ARE", color = Muted, style = MaterialTheme.typography.labelMedium)
                Spacer(Modifier.height(10.dp))
                Text("Add a media link", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                Text("Share a link to check for supported options.", color = Muted)
                Spacer(Modifier.height(16.dp))
                Button(onClick = onAdd, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) {
                    Text("＋  Add link")
                }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = onQuick, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) {
                    Text("Open Smart Capture")
                }
            }
        }
        Spacer(Modifier.height(22.dp))
        Text("DESIGNED FOR CONTROL", color = Muted, style = MaterialTheme.typography.labelMedium)
        Spacer(Modifier.height(12.dp))
        Text("01  Honest source detection", fontWeight = FontWeight.SemiBold)
        Text("Only show formats confirmed by a supported provider.", color = Muted, style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(12.dp))
        Text("02  Privacy first", fontWeight = FontWeight.SemiBold)
        Text("No account or tracking required for this MVP.", color = Muted, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun AddScreen(initialUrl: String, onBack: () -> Unit) {
    val context = LocalContext.current
    var url by remember(initialUrl) { mutableStateOf(initialUrl) }
    var result by remember { mutableStateOf("") }
    var showProviderDialog by remember { mutableStateOf(false) }
    val resolution = remember(url) { com.veloza.app.source.SourceResolver().resolve(url) }
    val directMedia = resolution.action == com.veloza.app.source.SourceAction.DIRECT_DOWNLOAD
    LaunchedEffect(url) {
        showProviderDialog = resolution.providerName == "TikTok" &&
            resolution.action == com.veloza.app.source.SourceAction.OPEN_OFFICIAL_PROVIDER
    }

    Page {
        TextButton(onClick = onBack) { Text("← Back") }
        Spacer(Modifier.height(16.dp))
        Text("Add a link", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("Share a public media link or paste a direct file URL.", color = Muted)
        Spacer(Modifier.height(22.dp))
        OutlinedTextField(value = url, onValueChange = { url = it; result = "" }, modifier = Modifier.fillMaxWidth(), label = { Text("Media URL") }, placeholder = { Text("https://…") }, singleLine = true)
        Spacer(Modifier.height(12.dp))
        Surface(color = Panel, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(14.dp)) {
                Text(if (resolution.action == com.veloza.app.source.SourceAction.INVALID_URL) "WAITING FOR A VALID LINK" else if (directMedia) "DIRECT MEDIA FILE DETECTED" else resolution.providerName.uppercase() + " · OFFICIAL FLOW", color = if (directMedia) Color(0xFF8CE6B8) else Muted, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(5.dp))
                Text(resolution.message, color = Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
        Spacer(Modifier.height(14.dp))
        if (directMedia) {
            Button(onClick = { result = runCatching { val id = DownloadEngine.enqueue(context, url); "ডাউনলোড শুরু হয়েছে। Android notification থেকে progress দেখুন। (ID: " + id + ")" }.getOrElse { "ডাউনলোড শুরু করা যায়নি: " + (it.message ?: "অজানা সমস্যা") } }, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) { Text("↓  Download with VELOZA") }
        } else {
            OutlinedButton(
                onClick = { showProviderDialog = true },
                enabled = UrlValidator.isHttpUrl(url),
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            ) { Text(if (resolution.providerName == "TikTok") "View TikTok link status" else "View source status") }
        }
        if (result.isNotBlank()) { Spacer(Modifier.height(12.dp)); Text(result, color = Muted, style = MaterialTheme.typography.bodySmall) }
        Spacer(Modifier.height(12.dp))
        Text("শুধু নিজের বা ডাউনলোডের অনুমতি থাকা public media ব্যবহার করুন। VELOZA DRM, login wall বা private stream bypass করে না।", color = Muted, style = MaterialTheme.typography.labelSmall)
    }
    if (showProviderDialog) {
        AlertDialog(
            onDismissRequest = { showProviderDialog = false },
            title = { Text("${resolution.providerName} link detected") },
            text = {
                Text(
                    "এই build-এ ${resolution.providerName}-এর জন্য কার্যকর direct-download integration নেই। তাই VELOZA তোমাকে হঠাৎ করে অন্য অ্যাপে redirect করবে না এবং ভুয়া quality/download option দেখাবে না। অনুমোদিত downloader যুক্ত না হওয়া পর্যন্ত এই লিংকের download configuration পাওয়া যাচ্ছে না।"
                )
            },
            confirmButton = {
                TextButton(onClick = { showProviderDialog = false }) { Text("Close") }
            }
        )
    }
}

@Composable
private fun SettingsScreen() {
    val context = LocalContext.current
    var enabled by remember { mutableStateOf(hasNotificationAccess(context)) }
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) enabled = hasNotificationAccess(context)
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    Page {
        Text("Settings", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(18.dp))
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("Smart media detection", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(5.dp))
                Text(
                    if (enabled) "Notification access is enabled. VELOZA can show the active media title when the player exposes it."
                    else "Notification access is optional. Share → VELOZA and supported direct-link downloads work without it. Enable it only for automatic media-title detection.",
                    color = Muted, style = MaterialTheme.typography.bodySmall
                )
                if (!enabled) {
                    Spacer(Modifier.height(10.dp))
                    Text("Android 13 বা নতুন সংস্করণে sideload করা অ্যাপের জন্য এই অনুমতি Restricted settings হিসেবে আটকে থাকতে পারে। APK-এর উৎস যাচাই ও অ্যাপটিকে বিশ্বাস করার পরেই অনুমতি দিন:",
                        color = Muted, style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(6.dp))
                    Text("১. Open VELOZA app info চাপুন।\n২. ওপরের ⋮ মেনু খুলুন।\n৩. Allow restricted settings নির্বাচন করুন।\n৪. ফিরে এসে Open notification access settings চাপুন।\n৫. VELOZA চালু করে অনুমতি নিশ্চিত করুন।",
                        color = Color.White, style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(6.dp))
                    Text("Play Protect সতর্কতা দেখালে সেটি উপেক্ষা করবেন না। আগে APK-এর উৎস ও প্রকাশকের পরিচয় যাচাই করুন।",
                        color = Muted, style = MaterialTheme.typography.bodySmall)
                }
                Spacer(Modifier.height(12.dp))
                OutlinedButton(
                    onClick = { context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) },
                    modifier = Modifier.fillMaxWidth()
                ) { Text(if (enabled) "Manage notification access" else "Open notification access settings") }
                if (!enabled) {
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = {
                            context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                android.net.Uri.parse("package:${context.packageName}")))
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Open VELOZA app info") }
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        Text("Downloads", fontWeight = FontWeight.SemiBold)
        Text("Android Download Manager handles progress and completion notifications for supported direct media files.", color = Muted)
        Spacer(Modifier.height(14.dp))
        Text("Appearance", fontWeight = FontWeight.SemiBold)
        Text("Dark theme · Native Android", color = Muted)
        Spacer(Modifier.height(14.dp))
        Text("About VELOZA", fontWeight = FontWeight.SemiBold)
        Text("Version 0.5.0 · Your Media, Organized.", color = Muted)
    }
}

@Composable
private fun InfoScreen(title: String, detail: String, onBack: () -> Unit) {
    Page {
        TextButton(onClick = onBack) { Text("← Back") }
        Spacer(Modifier.height(18.dp))
        Text(title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(14.dp))
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Text(detail, Modifier.padding(18.dp), color = Muted)
        }
    }
}

@Composable
private fun SimpleScreen(title: String, detail: String) {
    Page {
        Text(title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(16.dp))
        Text(detail, color = Muted)
    }
}
