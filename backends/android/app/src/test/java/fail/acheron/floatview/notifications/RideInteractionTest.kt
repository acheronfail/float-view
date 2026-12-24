package fail.acheron.floatview.notifications

import fail.acheron.floatview.application.LiveActivityState
import fail.acheron.floatview.application.LiveActivityState.PackageAction
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class RideInteractionTest {
    private val interaction = RideInteraction()
    private val disable = PackageAction(42, false)
    private fun step(now: Long = 0) = interaction.update(disable, now)!!

    @Test fun onlyExplicitConfirmationCanDisableAndCannotRepeat() {
        val initial = step()
        assertNull(interaction.tap(initial.token, false, 100))
        val warning = step(101)
        assertEquals(10_100L, warning.confirmUntil)
        assertNull(interaction.tap(initial.token, false, 102))
        assertSame(warning, step(103))
        assertSame(disable, interaction.tap(warning.token, false, 10_099))
        assertNull(interaction.tap(warning.token, false, 10_099))
    }

    @Test fun cancelExpiryDismissalAndRecreationInvalidateWarnings() {
        for (event in listOf("cancel", "timeout", "refresh", "dismiss", "revoke")) {
            assertNull(interaction.tap(step().token, false, 0))
            val warning = step()
            assertNull(RideInteraction().tap(warning.token, false, 1))
            when (event) {
                "cancel" -> assertNull(interaction.tap(warning.token, true, 1))
                "timeout" -> assertNull(interaction.tap(warning.token, false, 10_000))
                "refresh" -> assertNull(step(10_000).confirmUntil)
                "dismiss" -> interaction.clear()
                "revoke" -> interaction.update(null, 1)
            }
            assertNull(step().confirmUntil)
            assertNull(interaction.tap(warning.token, false, 2))
        }
    }

    @Test fun enableIsSingleUseAndDoesNotAcceptOldConfirmation() {
        interaction.tap(step().token, false, 0)
        val warning = step()
        val enable = PackageAction(43, true)
        val next = interaction.update(enable, 1)!!
        assertNull(interaction.tap(warning.token, false, 2))
        assertSame(enable, interaction.tap(next.token, false, 3))
        assertNull(interaction.tap(next.token, false, 4))
    }

    @Test fun transportAndContinuousEligibilityMatterEvenWhenTheRideSurvives() {
        val value = JSONObject("""{"generation":7,"imperial_distance":false,"imperial_temperature":false,
            "footpad_left":"neutral","footpad_right":"neutral"}""")
        fun decode(previous: LiveActivityState?, generation: Long?) = LiveActivityState.decode(
            value.put("package_action", generation?.let { JSONObject().put("generation", it).put("enabled", false) }),
            previous,
        )
        val first = decode(null, 42)
        val same = decode(first, 42)
        assertSame(first.packageAction, same.packageAction)
        val initial = interaction.update(first.packageAction, 0)!!
        interaction.tap(initial.token, false, 1)
        val warning = interaction.update(same.packageAction, 2)!!
        assertNotNull(warning.confirmUntil)
        val busy = decode(same, null)
        assertNull(busy.packageAction)
        val restored = decode(busy, 42)
        assertNull(interaction.update(restored.packageAction, 3)!!.confirmUntil)
        assertNull(interaction.tap(warning.token, false, 4))
        val reconnect = decode(restored, 43)
        assertEquals(43L, reconnect.packageAction!!.generation)
        assertNotSame(restored.packageAction, reconnect.packageAction)
    }
}
