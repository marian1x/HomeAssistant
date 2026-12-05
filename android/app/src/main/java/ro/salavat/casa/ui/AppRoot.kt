package ro.salavat.casa.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.ElectricCar
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Widgets
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlin.time.Duration.Companion.seconds
import ro.salavat.casa.data.AuthState
import ro.salavat.casa.data.KILLSWITCH
import ro.salavat.casa.data.Live
import ro.salavat.casa.data.Prefs
import ro.salavat.casa.data.Repository
import ro.salavat.casa.data.Snapshot
import ro.salavat.casa.data.buildDevices
import ro.salavat.casa.data.optStringOrNull
import ro.salavat.casa.ui.components.AuroraBackground
import ro.salavat.casa.ui.components.EnergyMix
import ro.salavat.casa.ui.components.Flows
import ro.salavat.casa.ui.devices.DeviceSheet
import ro.salavat.casa.ui.devices.DevicesScreen
import ro.salavat.casa.ui.devices.Pill
import ro.salavat.casa.ui.energy.BatteryScreen
import ro.salavat.casa.ui.energy.EnergyScreen
import ro.salavat.casa.ui.energy.GridScreen
import ro.salavat.casa.ui.energy.HouseScreen
import ro.salavat.casa.ui.energy.InverterScreen
import ro.salavat.casa.ui.home.HomeScreen
import ro.salavat.casa.ui.login.LoginScreen
import ro.salavat.casa.ui.policy.PolicyScreen
import ro.salavat.casa.ui.settings.AuditScreen
import ro.salavat.casa.ui.settings.SettingsScreen
import ro.salavat.casa.ui.tesla.DriveScreen
import ro.salavat.casa.ui.tesla.TeslaScreen
import ro.salavat.casa.ui.theme.Energy
import ro.salavat.casa.update.Updater

enum class Tab(val route: String, val label: String, val icon: ImageVector) {
    HOME("home", "Acasă", Icons.Rounded.Home),
    ENERGY("energy", "Energie", Icons.Rounded.Bolt),
    DEVICES("devices", "Dispozitive", Icons.Rounded.Widgets),
    TESLA("tesla", "Tesla", Icons.Rounded.ElectricCar),
    SETTINGS("settings", "Setări", Icons.Rounded.Settings);

    companion object { fun of(route: String?) = entries.firstOrNull { it.route == route } }
}

/** Formats HA data freshness age in seconds (port of Freshness in src/ui.tsx). */
fun formatFreshness(ageSec: Long?): String = when {
    ageSec == null -> ""
    ageSec < 10 -> "acum"
    ageSec < 60 -> "${ageSec}s"
    ageSec < 3600 -> "${ageSec / 60}m"
    else -> "${ageSec / 3600}h"
}

/** Returns global alert banner copy when killswitch is active or energy policy reports an error. */
fun globalAlertMessage(snapshot: Snapshot): String? {
    if (!snapshot.connected) return null
    if (snapshot.states[KILLSWITCH]?.state == "on") {
        return "Pauza globală a automatizărilor este activă. Controlul manual rămâne disponibil."
    }
    val policy = snapshot.states["sensor.home_energy_policy_status"] ?: return null
    val lastError = policy.attrs.optStringOrNull("last_error")
    if (lastError != null) return "Politica Energie raportează o eroare: $lastError."
    if (policy.state == "Eroare, control suspendat") return "Politica Energie raportează o eroare: control suspendat."
    return null
}

@Composable
fun AppRoot(repo: Repository, prefs: Prefs, updater: Updater, route: String?, onRouteHandled: () -> Unit, locked: Boolean, onUnlock: () -> Unit) {
    val auth by repo.auth.collectAsState()
    val snapshot by repo.snapshot.collectAsState()
    val staticBg by prefs.staticBackground.collectAsState()
    val mix = remember(snapshot) { snapshot?.let { Flows.of(it).mix() } ?: EnergyMix() }
    AuroraBackground(mix, staticBackground = staticBg) {
        when {
            auth == AuthState.SIGNED_OUT -> LoginScreen(repo)
            locked -> LockScreen(onUnlock)
            snapshot == null -> Loading(repo)
            else -> Main(repo, prefs, updater, route, onRouteHandled)
        }
    }
}

@Composable
private fun Loading(repo: Repository) {
    val live by repo.live.collectAsState()
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        CircularProgressIndicator()
        Spacer(Modifier.height(16.dp))
        Text(
            when (val l = live) { is Live.Offline -> "Fără conexiune: ${l.reason}\nReîncerc automat."; else -> "Se conectează la casă…" },
            textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun LockScreen(onUnlock: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Icon(Icons.Rounded.Fingerprint, null, Modifier.size(72.dp), tint = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(16.dp))
        Text("Casa Salavat este blocată", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(20.dp))
        Button(onClick = onUnlock) { Text("Deblochează") }
    }
}

@Composable
private fun Main(repo: Repository, prefs: Prefs, updater: Updater, route: String?, onRouteHandled: () -> Unit) {
    val s by repo.snapshot.collectAsState()
    val snapshot = s ?: return
    val live by repo.live.collectAsState()
    val nav = rememberSaveable(saver = Nav.Saver) { Nav() }
    Tab.of(route)?.let { nav.go(it); onRouteHandled() }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val commands = remember { Commands(repo, scope, snackbar) }
    val wide = LocalConfiguration.current.screenWidthDp >= 600
    var searching by remember { mutableStateOf(false) }
    val alertText = globalAlertMessage(snapshot)
    // System back closes a detail screen first, then returns to Home, then leaves the app.
    BackHandler(enabled = nav.stack.isNotEmpty() || nav.tab != Tab.HOME) {
        if (nav.stack.isNotEmpty()) nav.pop() else nav.go(Tab.HOME)
    }

    CompositionLocalProvider(LocalCommands provides commands, LocalNav provides nav) {
        Row(Modifier.fillMaxSize()) {
            if (wide) NavigationRail(containerColor = Color.Transparent, modifier = Modifier.statusBarsPadding()) {
                Spacer(Modifier.height(12.dp))
                Tab.entries.forEach { t ->
                    NavigationRailItem(selected = nav.tab == t, onClick = { nav.go(t) }, icon = { Icon(t.icon, null) }, label = { Text(t.label) })
                }
            }
            Scaffold(
                modifier = Modifier.weight(1f),
                containerColor = Color.Transparent,
                contentWindowInsets = WindowInsets.safeDrawing,
                snackbarHost = { SnackbarHost(snackbar) },
                topBar = {
                    Column {
                        StatusStrip(snapshot.connected, live, snapshot.lastUpdate, snapshot.user?.name) { searching = true }
                        if (alertText != null) {
                            GlobalAlertBanner(
                                text = alertText,
                                showPolicyAction = nav.top != Sub.Policy,
                                onOpenPolicy = { nav.push(Sub.Policy) },
                            )
                        }
                    }
                },
                bottomBar = {
                    if (!wide) NavigationBar(containerColor = MaterialTheme.colorScheme.surfaceContainer) {
                        Tab.entries.forEach { t ->
                            NavigationBarItem(
                                selected = nav.tab == t, onClick = { nav.go(t) }, icon = { Icon(t.icon, null) }, label = { Text(t.label) },
                                colors = NavigationBarItemDefaults.colors(indicatorColor = MaterialTheme.colorScheme.primaryContainer),
                            )
                        }
                    }
                },
            ) { padding ->
                AnimatedContent(nav.top ?: nav.tab, transitionSpec = { fadeIn(tween(220)) togetherWith fadeOut(tween(120)) }, label = "screen") { screen ->
                    val back = { nav.pop() }
                    when (screen) {
                        Tab.HOME -> HomeScreen(snapshot, padding)
                        Tab.ENERGY -> EnergyScreen(snapshot, repo, padding)
                        Tab.DEVICES -> DevicesScreen(snapshot, padding)
                        Tab.TESLA -> TeslaScreen(snapshot, repo, padding)
                        Tab.SETTINGS -> SettingsScreen(snapshot, repo, prefs, updater, padding)
                        Sub.Inverter -> InverterScreen(snapshot, repo, padding, back)
                        Sub.Battery -> BatteryScreen(snapshot, repo, padding, back)
                        Sub.House -> HouseScreen(snapshot, repo, padding, back)
                        Sub.Grid -> GridScreen(snapshot, repo, padding, back)
                        Sub.Policy -> PolicyScreen(snapshot, repo, padding, back)
                        Sub.Audit -> AuditScreen(repo, padding, back)
                        is Sub.TeslaDrive -> DriveScreen(screen.drive, repo, padding, back)
                        else -> Unit
                    }
                }
            }
        }
        // The sheet follows live state: it re-resolves the device from each new snapshot.
        nav.device?.let { id ->
            val device = remember(snapshot, id) { buildDevices(snapshot).firstOrNull { it.id == id } }
            if (device == null) nav.device = null else DeviceSheet(device, snapshot) { nav.device = null }
        }
        if (searching) SearchDialog(snapshot) { searching = false }
        ConfirmHost(commands)
    }
}

@Composable
private fun GlobalAlertBanner(text: String, showPolicyAction: Boolean, onOpenPolicy: () -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.errorContainer,
        contentColor = MaterialTheme.colorScheme.onErrorContainer,
    ) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.Rounded.Shield, null, Modifier.size(18.dp))
            Text(text, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
            if (showPolicyAction) {
                TextButton(onClick = onOpenPolicy) {
                    Text("Politica", color = MaterialTheme.colorScheme.onErrorContainer)
                }
            }
        }
    }
}

@Composable
private fun StatusStrip(connected: Boolean, live: Live, lastUpdate: Double, name: String?, onSearch: () -> Unit) {
    // Isolated 10 s freshness tick so the rest of the screen does not recompose.
    var nowSec by remember { mutableLongStateOf(System.currentTimeMillis() / 1000L) }
    LaunchedEffect(connected, live, lastUpdate) {
        if (!connected || live !is Live.Online || lastUpdate <= 0.0) return@LaunchedEffect
        nowSec = System.currentTimeMillis() / 1000L
        while (true) {
            delay(10.seconds)
            nowSec = System.currentTimeMillis() / 1000L
        }
    }
    val ageSec = if (connected && live is Live.Online && lastUpdate > 0.0) (nowSec - lastUpdate.toLong()).coerceAtLeast(0L) else null
    val stale = ageSec != null && ageSec > 120L
    val ageText = formatFreshness(ageSec)
    Row(
        Modifier.fillMaxWidth()
            .background(Brush.verticalGradient(listOf(MaterialTheme.colorScheme.background.copy(alpha = 0.96f), MaterialTheme.colorScheme.background.copy(alpha = 0.82f))))
            .statusBarsPadding().padding(horizontal = 16.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text("Casa Salavat", style = MaterialTheme.typography.titleMedium)
            name?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        IconButton(onClick = onSearch) { Icon(Icons.Rounded.Search, "Caută") }
        val (text, color) = when {
            live is Live.Offline -> "Offline" to MaterialTheme.colorScheme.error
            live is Live.Connecting -> "Conectare…" to Energy.solar
            !connected -> "HA deconectat" to MaterialTheme.colorScheme.error
            else -> {
                val label = if (ageText.isNotEmpty()) "HA Live · $ageText" else "HA Live"
                label to (if (stale) Energy.solar else Energy.load)
            }
        }
        Pill(text, color)
    }
}
