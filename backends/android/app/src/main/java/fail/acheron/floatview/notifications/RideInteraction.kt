package fail.acheron.floatview.notifications

import fail.acheron.floatview.application.LiveActivityState.PackageAction
import java.util.UUID

/** One immutable notification step. A second tap on Disable cannot act as Confirm. */
class RideControl(val action: PackageAction, val confirmUntil: Long? = null) {
    val token = UUID.randomUUID().toString()
    val submits: Boolean get() = action.enabled || confirmUntil != null
}

/** Owned by the foreground service on the main thread. Times are elapsed realtime. */
internal class RideInteraction {
    private var current: RideControl? = null

    fun update(action: PackageAction?, now: Long): RideControl? {
        val step = current
        if (action !== step?.action || (step?.confirmUntil != null && now >= step.confirmUntil)) {
            current = action?.let { RideControl(it) }
        }
        return current
    }

    fun clear() {
        current = null
    }

    fun tap(token: String?, cancel: Boolean, now: Long): PackageAction? {
        val step = current ?: return null
        if (step.token != token) return null
        clear()
        if (cancel) return null
        if (step.action.enabled) return step.action
        if (step.confirmUntil != null) return step.action.takeIf { now < step.confirmUntil }
        current = RideControl(step.action, now + 10_000)
        return null
    }
}
