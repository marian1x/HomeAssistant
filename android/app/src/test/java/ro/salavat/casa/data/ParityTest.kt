package ro.salavat.casa.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import ro.salavat.casa.ui.AwaitTracker
import ro.salavat.casa.ui.formatFreshness
import ro.salavat.casa.ui.globalAlertMessage
import ro.salavat.casa.ui.makePending
import ro.salavat.casa.ui.policy.coldChargeTempSourceLabel
import kotlin.time.Duration.Companion.milliseconds

/** Unit tests for 2026-12-05 Web / Server / HA parity features. */
class ParityTest {
    private fun entity(id: String, state: String, attrs: String = "{}") =
        EntityState(id, state, JSONObject(attrs), null)

    @Test fun pendingMatchersCoverDeviceActions() {
        val fan = makePending("climate.air", "Whirlpool", "set_fan_mode", "high")!!
        assertEquals("ventilator high", fan.summary)
        assertFalse(fan.match(entity("climate.air", "heat", """{"fan_mode":"low"}""")))
        assertTrue(fan.match(entity("climate.air", "heat", """{"fan_mode":"high"}""")))

        val temp = makePending("climate.air", "Whirlpool", "set_temperature", 25.0)!!
        assertEquals("25 °C", temp.summary)
        assertFalse(temp.match(entity("climate.air", "heat", """{"temperature":23.0}""")))
        assertTrue(temp.match(entity("climate.air", "heat", """{"temperature":25.0}""")))

        val hvac = makePending("climate.air", "Whirlpool", "set_hvac_mode", "cool")!!
        assertEquals("mod cool", hvac.summary)
        assertTrue(hvac.match(entity("climate.air", "cool")))
        assertFalse(hvac.match(entity("climate.air", "heat")))

        val bright = makePending("light.living_room_light_1", "Hue", "set_brightness", 60)!!
        assertEquals("luminozitate 60%", bright.summary)
        assertTrue(bright.match(entity("light.living_room_light_1", "on", """{"brightness":153}""")))
        assertFalse(bright.match(entity("light.living_room_light_1", "on", """{"brightness":64}""")))

        val vol = makePending("media_player.living_nest_speaker", "Boxa", "set_volume", 40)!!
        assertEquals("volum 40%", vol.summary)
        assertTrue(vol.match(entity("media_player.living_nest_speaker", "playing", """{"volume_level":0.41}""")))
        assertFalse(vol.match(entity("media_player.living_nest_speaker", "playing", """{"volume_level":0.2}""")))

        val mute = makePending("media_player.living_nest_speaker", "Boxa", "set_mute", "on")!!
        assertEquals("fără sunet", mute.summary)
        assertTrue(mute.match(entity("media_player.living_nest_speaker", "playing", """{"is_volume_muted":true}""")))
        assertFalse(mute.match(entity("media_player.living_nest_speaker", "playing", """{"is_volume_muted":false}""")))

        val sw = makePending("switch.living", "Living", "turn_on")!!
        assertEquals("pornit", sw.summary)
        assertTrue(sw.match(entity("switch.living", "on")))
        assertFalse(sw.match(entity("switch.living", "off")))

        val climateOn = makePending("climate.salavat_t3_hvac_climate_system", "Tesla", "turn_on")!!
        assertTrue(climateOn.match(entity("climate.salavat_t3_hvac_climate_system", "heat_cool")))
        assertFalse(climateOn.match(entity("climate.salavat_t3_hvac_climate_system", "off")))

        assertNull("stateless button press has no confirmation matcher", makePending("button.salavat_t3_horn", "Claxon", "press"))
    }

    @Test fun bmsParsesAmbientTempAndHeaterWarning() {
        val withWarning = Bms.parse(
            JSONObject(
                """
                {
                  "available": true,
                  "status": "OK",
                  "heater_warning": "Încălzitor posibil blocat sub 1 °C",
                  "latest": {
                    "ts": 1700000000,
                    "heater_phase": "asteapta incarcare",
                    "pack": {
                      "cells": [3.31, 3.32],
                      "cell_temps": [0.4, 0.7],
                      "cell_min": 3.31,
                      "cell_max": 3.32,
                      "cell_spread_mv": 10,
                      "mos_temp": 4.5,
                      "ambient_temp": -1.2
                    }
                  }
                }
                """.trimIndent(),
            ),
        )
        assertEquals(4.5, withWarning.mosTemp!!, 1e-6)
        assertEquals(-1.2, withWarning.ambientTemp!!, 1e-6)
        assertEquals("Încălzitor posibil blocat sub 1 °C", withWarning.heaterWarning)

        val noWarning = Bms.parse(JSONObject("""{"available": true, "status": "OK", "heater_warning": null, "latest": {"ts": 1, "pack": {"cells": [3.3]}}}"""))
        assertNull(noWarning.heaterWarning)
        assertNull(noWarning.ambientTemp)
    }

    @Test fun coldChargeTempSourceLabelsMatchWeb() {
        assertEquals("Celulă min BLE", coldChargeTempSourceLabel("ble_min"))
        assertEquals("Baterie (Deye)", coldChargeTempSourceLabel("deye"))
        assertEquals("Baterie (Deye)", coldChargeTempSourceLabel(null))
    }

    @Test fun globalAlertDetectsKillswitchAndPolicyErrors() {
        val ok = Snapshot.parse(JSONObject("""{"csrf":"c","connected":true,"states":{"input_boolean.ha_automation_killswitch":{"entity_id":"input_boolean.ha_automation_killswitch","state":"off","attributes":{}},"sensor.home_energy_policy_status":{"entity_id":"sensor.home_energy_policy_status","state":"Activ","attributes":{"last_error":null}}}}"""))
        assertNull(globalAlertMessage(ok))

        val killed = Snapshot.parse(JSONObject("""{"csrf":"c","connected":true,"states":{"input_boolean.ha_automation_killswitch":{"entity_id":"input_boolean.ha_automation_killswitch","state":"on","attributes":{}}}}"""))
        assertTrue(globalAlertMessage(killed)!!.contains("Pauza globală"))

        val errAttr = Snapshot.parse(JSONObject("""{"csrf":"c","connected":true,"states":{"sensor.home_energy_policy_status":{"entity_id":"sensor.home_energy_policy_status","state":"Activ","attributes":{"last_error":"Deye offline"}}}}"""))
        assertTrue(globalAlertMessage(errAttr)!!.contains("Deye offline"))

        val suspended = Snapshot.parse(JSONObject("""{"csrf":"c","connected":true,"states":{"sensor.home_energy_policy_status":{"entity_id":"sensor.home_energy_policy_status","state":"Eroare, control suspendat","attributes":{}}}}"""))
        assertNotNull(globalAlertMessage(suspended))

        val disconnected = Snapshot.parse(JSONObject("""{"csrf":"c","connected":false,"states":{"input_boolean.ha_automation_killswitch":{"entity_id":"input_boolean.ha_automation_killswitch","state":"on","attributes":{}}}}"""))
        assertNull("do not double-warn when HA is offline", globalAlertMessage(disconnected))
    }

    @Test fun freshnessFormattingMatchesWeb() {
        assertEquals("", formatFreshness(null))
        assertEquals("acum", formatFreshness(0))
        assertEquals("acum", formatFreshness(9))
        assertEquals("10s", formatFreshness(10))
        assertEquals("59s", formatFreshness(59))
        assertEquals("1m", formatFreshness(60))
        assertEquals("2m", formatFreshness(125))
        assertEquals("1h", formatFreshness(3600))
    }

    @Test fun diacriticsInsensitiveSearchMatchesRomanianText() {
        assertEquals("lumina dormitor", normalizeSearch("Lumină Dormitor"))
        assertTrue(normalizeSearch("Încălzire etaj · Șemineu · Țintă").contains(normalizeSearch("incalzire etaj")))
        assertTrue(normalizeSearch("Băieți și Părinți").contains(normalizeSearch("baieti si parinti")))
    }

    @Test fun deviceWorkingStateDetectsActiveDevices() {
        fun dev(state: String, pending: Boolean = false) = Device(
            id = "d", name = "Test", area = "Living", floor = "Parter", manufacturer = "",
            entries = emptyList(), primary = entity("climate.air", state), kind = "climate", pending = pending,
        )
        assertTrue(isDeviceWorking(dev("heat")))
        assertTrue(isDeviceWorking(dev("on")))
        assertFalse(isDeviceWorking(dev("off")))
        assertFalse(isDeviceWorking(dev("idle")))
        assertFalse(isDeviceWorking(dev("standby")))
        assertFalse(isDeviceWorking(dev("paused")))
        assertFalse(isDeviceWorking(dev("unavailable")))
        assertFalse(isDeviceWorking(dev("on", pending = true)))
    }

    @Test fun awaitTrackerConfirmsOnSseDeltaWithoutOptimisticState() = runBlocking {
        val initial = Snapshot.parse(
            JSONObject(
                """
                {"csrf":"c","connected":true,"states":{
                  "climate.air":{"entity_id":"climate.air","state":"heat","attributes":{"friendly_name":"Whirlpool","fan_mode":"low"}}
                }}
                """.trimIndent(),
            ),
        )
        val flow = MutableStateFlow<Snapshot?>(initial)
        val messages = mutableListOf<String>()
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        try {
            val tracker = AwaitTracker(scope, flow, messages::add, timeoutMs = 5_000L)
            assertTrue(tracker.track("climate.air", "set_fan_mode", "high", "Whirlpool"))
            // State is NOT mutated optimistically; pending indicator is active.
            assertEquals("low", flow.value!!.states["climate.air"]!!.attrs.optString("fan_mode"))
            assertEquals("ventilator high", tracker.awaiting["climate.air"]?.summary)
            assertTrue(messages.isEmpty())

            // Unrelated delta does not clear pending confirmation.
            flow.value = initial.withDelta(
                JSONObject("""{"type":"delta","states":{"climate.air":{"entity_id":"climate.air","state":"heat","attributes":{"friendly_name":"Whirlpool","fan_mode":"medium"}}}}"""),
            )
            assertNotNull(tracker.awaiting["climate.air"])
            assertTrue(messages.isEmpty())

            // Real HA confirmation clears pending and notifies user.
            flow.value = initial.withDelta(
                JSONObject("""{"type":"delta","states":{"climate.air":{"entity_id":"climate.air","state":"heat","attributes":{"friendly_name":"Whirlpool","fan_mode":"high"}}}}"""),
            )
            assertNull(tracker.awaiting["climate.air"])
            assertEquals(listOf("Confirmat de aparat: Whirlpool → ventilator high."), messages)

            // Already matching target does not register a pending entry.
            assertFalse(tracker.track("climate.air", "set_fan_mode", "high", "Whirlpool"))
            assertNull(tracker.awaiting["climate.air"])
        } finally {
            scope.cancel()
        }
    }

    @Test fun awaitTrackerNotifiesHonestlyAfterTimeout() = runBlocking {
        val initial = Snapshot.parse(
            JSONObject(
                """
                {"csrf":"c","connected":true,"states":{
                  "climate.air":{"entity_id":"climate.air","state":"heat","attributes":{"friendly_name":"Whirlpool","fan_mode":"low"}}
                }}
                """.trimIndent(),
            ),
        )
        val flow = MutableStateFlow<Snapshot?>(initial)
        val messages = mutableListOf<String>()
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        try {
            val tracker = AwaitTracker(scope, flow, messages::add, timeoutMs = 80L)
            assertTrue(tracker.track("climate.air", "set_fan_mode", "high", "Whirlpool"))
            delay(250.milliseconds)
            assertNull(tracker.awaiting["climate.air"])
            assertEquals(
                listOf("Whirlpool: comanda (ventilator high) a fost trimisă la HA, dar aparatul nu a confirmat încă noua stare."),
                messages,
            )
        } finally {
            scope.cancel()
        }
    }
}
