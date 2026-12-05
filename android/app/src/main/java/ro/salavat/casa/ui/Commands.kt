package ro.salavat.casa.ui

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import ro.salavat.casa.data.EntityState
import ro.salavat.casa.data.Layout
import ro.salavat.casa.data.Repository
import ro.salavat.casa.data.Snapshot
import ro.salavat.casa.data.fmt
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.time.Duration.Companion.milliseconds

/** A confirmation waiting for the user; [run] is what happens on "Confirmă". */
data class PendingCommand(val title: String, val text: String, val key: String, val success: String?, val run: suspend () -> Unit)

/**
 * Tracks a command accepted by HA that is waiting for real device confirmation via SSE
 * (port of PendingConfirm / makePending() in web src/ui.tsx). Never mutates UI state optimistically.
 */
data class PendingConfirm(
    val entityId: String,
    val deviceName: String,
    val summary: String,
    val match: (EntityState?) -> Boolean,
    val sentAt: Long,
)

const val AWAIT_TIMEOUT_MS = 45_000L

/** Builds a real-confirmation matcher for a sent HA command (matches src/ui.tsx makePending). */
fun makePending(
    entityId: String,
    deviceName: String,
    action: String,
    value: Any? = null,
    sentAt: Long = System.currentTimeMillis(),
): PendingConfirm? {
    fun asDouble(v: Any?): Double? = when (v) {
        is Number -> v.toDouble().takeIf { it.isFinite() }
        is String -> v.trim().toDoubleOrNull()?.takeIf { it.isFinite() }
        else -> null
    }
    return when {
        action == "set_fan_mode" && value != null -> PendingConfirm(
            entityId = entityId,
            deviceName = deviceName,
            summary = "ventilator $value",
            match = { s -> s?.attrs?.optString("fan_mode") == value.toString() },
            sentAt = sentAt,
        )
        action == "set_temperature" && value != null -> {
            val target = asDouble(value) ?: return null
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = "${fmt(target)} °C",
                match = { s -> s?.attrDouble("temperature")?.let { abs(it - target) < 0.05 } == true },
                sentAt = sentAt,
            )
        }
        (action == "set_hvac_mode" || action == "set_operation_mode") && value != null -> PendingConfirm(
            entityId = entityId,
            deviceName = deviceName,
            summary = "mod $value",
            match = { s -> s?.state == value.toString() },
            sentAt = sentAt,
        )
        action == "set_value" && value != null -> {
            val target = asDouble(value)
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = target?.let { fmt(it) } ?: value.toString(),
                match = { s ->
                    if (target != null) s?.number?.let { abs(it - target) < 0.05 } == true
                    else s?.state?.startsWith(value.toString()) == true
                },
                sentAt = sentAt,
            )
        }
        action == "set_volume" && value != null -> {
            val target = asDouble(value)?.roundToInt() ?: return null
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = "volum $target%",
                match = { s -> s?.attrDouble("volume_level")?.let { abs((it * 100.0).roundToInt() - target) <= 2 } == true },
                sentAt = sentAt,
            )
        }
        action == "set_mute" && value != null -> {
            val wantMuted = value.toString() == "on"
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = if (wantMuted) "fără sunet" else "sunet pornit",
                match = { s -> s?.attrs?.has("is_volume_muted") == true && s.attrs.optBoolean("is_volume_muted") == wantMuted },
                sentAt = sentAt,
            )
        }
        action == "set_brightness" && value != null -> {
            val target = asDouble(value)?.roundToInt() ?: return null
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = "luminozitate $target%",
                match = { s -> s?.attrDouble("brightness")?.let { abs((it / 255.0 * 100.0).roundToInt() - target) <= 3 } == true },
                sentAt = sentAt,
            )
        }
        action == "turn_on" || action == "turn_off" -> {
            val goal = if (action == "turn_on") "on" else "off"
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = if (goal == "on") "pornit" else "oprit",
                match = { s ->
                    if (entityId.startsWith("climate.") && goal == "on") s != null && s.valid && s.state != "off"
                    else s?.state == goal
                },
                sentAt = sentAt,
            )
        }
        action == "lock" || action == "unlock" -> {
            val goal = if (action == "lock") "locked" else "unlocked"
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = if (goal == "locked") "încuiat" else "descuiat",
                match = { s -> s?.state == goal },
                sentAt = sentAt,
            )
        }
        action == "open_cover" || action == "close_cover" -> {
            val goal = if (action == "open_cover") "open" else "closed"
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = if (goal == "open") "deschis" else "închis",
                match = { s -> s?.state == goal },
                sentAt = sentAt,
            )
        }
        action == "select_option" && value != null -> PendingConfirm(
            entityId = entityId,
            deviceName = deviceName,
            summary = value.toString(),
            match = { s -> s?.state == value.toString() },
            sentAt = sentAt,
        )
        action == "set_preset_mode" && value != null -> PendingConfirm(
            entityId = entityId,
            deviceName = deviceName,
            summary = "mod $value",
            match = { s -> s?.attrs?.optString("preset_mode") == value.toString() },
            sentAt = sentAt,
        )
        action == "media_play" || action == "media_pause" -> {
            val goal = if (action == "media_play") "playing" else "paused"
            PendingConfirm(
                entityId = entityId,
                deviceName = deviceName,
                summary = if (goal == "playing") "redare" else "pauză",
                match = { s -> s?.state == goal },
                sentAt = sentAt,
            )
        }
        else -> null
    }
}

/**
 * Tracks commands waiting for real SSE confirmation from Home Assistant (no optimistic state)
 * and emits an honest notice after [timeoutMs] (45 s) if the device has not confirmed.
 */
internal class AwaitTracker(
    private val scope: CoroutineScope,
    private val snapshots: StateFlow<Snapshot?>,
    private val notify: (String) -> Unit,
    private val timeoutMs: Long = AWAIT_TIMEOUT_MS,
) {
    val awaiting = mutableStateMapOf<String, PendingConfirm>()
    private val timeouts = HashMap<String, Job>()

    init {
        scope.launch {
            snapshots.collect { snap -> if (snap != null) reconcile(snap) }
        }
    }

    fun track(entityId: String, action: String, value: Any? = null, deviceName: String? = null): Boolean {
        val snap = snapshots.value
        val current = snap?.states?.get(entityId)
        val resolvedName = deviceName?.takeIf { it.isNotBlank() } ?: current?.friendly ?: entityId
        val item = makePending(entityId, resolvedName, action, value) ?: return false
        if (item.match(current)) return false
        awaiting[entityId] = item
        timeouts.remove(entityId)?.cancel()
        timeouts[entityId] = scope.launch {
            delay(timeoutMs.milliseconds)
            expire(entityId, item.sentAt)
        }
        return true
    }

    fun reconcile(snapshot: Snapshot) {
        if (awaiting.isEmpty()) return
        val confirmed = awaiting.values.filter { it.match(snapshot.states[it.entityId]) }
        if (confirmed.isEmpty()) return
        for (item in confirmed) {
            awaiting.remove(item.entityId)
            timeouts.remove(item.entityId)?.cancel()
        }
        val last = confirmed.last()
        notify("Confirmat de aparat: ${last.deviceName} → ${last.summary}.")
    }

    private fun expire(entityId: String, sentAt: Long) {
        val cur = awaiting[entityId] ?: return
        if (cur.sentAt != sentAt) return
        val latest = snapshots.value?.states?.get(entityId)
        awaiting.remove(entityId)
        timeouts.remove(entityId)
        if (cur.match(latest)) {
            notify("Confirmat de aparat: ${cur.deviceName} → ${cur.summary}.")
        } else {
            notify("${cur.deviceName}: comanda (${cur.summary}) a fost trimisă la HA, dar aparatul nu a confirmat încă noua stare.")
        }
    }
}

/**
 * Sends commands exactly like the web UI: no optimistic state (the switch flips
 * only when HA reports the new state), a busy flag that ignores repeated taps,
 * confirmation for everything except lights, real SSE confirmation tracking with a
 * 45 s honest timeout, and no retries or offline queue.
 */
class Commands internal constructor(
    val repo: Repository,
    private val scope: CoroutineScope,
    private val notify: (String) -> Unit,
    timeoutMs: Long = AWAIT_TIMEOUT_MS,
) {
    constructor(repo: Repository, scope: CoroutineScope, snackbar: SnackbarHostState) : this(
        repo = repo,
        scope = scope,
        notify = { text ->
            scope.launch {
                snackbar.currentSnackbarData?.dismiss()
                snackbar.showSnackbar(text)
            }
        },
    )

    private val tracker = AwaitTracker(scope, repo.snapshot, notify, timeoutMs)
    val busy = mutableStateListOf<String>()
    val awaiting get() = tracker.awaiting
    var pending by mutableStateOf<PendingCommand?>(null)
        private set

    fun direct(entity: String, action: String, value: Any? = null, deviceName: String? = null) = launch(entity, null) {
        repo.command(entity, action, value)
        tracker.track(entity, action, value, deviceName)
    }

    fun confirm(entity: String, action: String, value: Any?, title: String, text: String, deviceName: String? = null) {
        pending = PendingCommand(title, text, entity, null) {
            repo.command(entity, action, value)
            val tracked = tracker.track(entity, action, value, deviceName)
            if (tracked) notify("Comandă trimisă la HA. Aștept confirmarea aparatului…")
        }
    }

    /** Any confirmed server action (Tesla limit, profile, policy…), with an optional success message. */
    fun confirmRun(title: String, text: String, key: String, success: String? = null, run: suspend () -> Unit) {
        pending = PendingCommand(title, text, key, success, run)
    }

    fun launch(key: String, success: String? = null, run: suspend () -> Unit) {
        if (key in busy) return
        busy += key
        scope.launch {
            try {
                run()
                success?.let { notify(it) }
            } catch (e: Exception) {
                notify(e.message ?: "Comanda nu a fost acceptată.")
            } finally {
                busy -= key
            }
        }
    }

    /** Display preference of this user (favorites, views, order); saved on the server. */
    fun layout(change: (Layout) -> Layout) {
        val current = repo.snapshot.value?.layout ?: return
        launch("layout") { repo.saveLayout(change(current)) }
    }

    fun message(text: String) { notify(text) }

    fun accept() {
        pending?.let { launch(it.key, it.success, it.run) }
        pending = null
    }

    fun dismiss() { pending = null }
}

val LocalCommands = staticCompositionLocalOf<Commands> { error("Commands not provided") }

@Composable
fun ConfirmHost(commands: Commands) {
    val p = commands.pending ?: return
    AlertDialog(
        onDismissRequest = commands::dismiss,
        title = { Text(p.title) },
        text = { Text(p.text) },
        confirmButton = { TextButton(onClick = commands::accept) { Text("Confirmă") } },
        dismissButton = { TextButton(onClick = commands::dismiss) { Text("Renunță") } },
    )
}
