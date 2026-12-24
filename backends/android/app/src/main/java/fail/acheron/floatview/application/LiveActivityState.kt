package fail.acheron.floatview.application

import org.json.JSONObject

/** Native presentation from Rust; no reconstruction of telemetry or estimation. */
data class LiveActivityState(
    val generation: Long,
    val observedAt: Long?,
    val source: String?,
    val percentage: Double?,
    /** Shared current-ride total, including saved distance restored on resume. */
    val distanceMeters: Double?,
    val batteryPercent: Double?,
    val batteryVoltage: Double?,
    val highestTemperatureC: Double?,
    val temperatureSource: String?,
    val imperialDistance: Boolean,
    val imperialTemperature: Boolean,
    val status: String?,
    val footpadLeft: String,
    val footpadRight: String,
    val packageAction: PackageAction? = null,
) {
    // Identity lasts only for one continuous offer, even if the service misses
    // a brief revocation between two notification refreshes.
    class PackageAction(val generation: Long, val enabled: Boolean)

    companion object {
        fun decode(value: JSONObject, previous: LiveActivityState? = null): LiveActivityState = LiveActivityState(
            generation = value.getLong("generation"),
            observedAt = if (value.isNull("observed_at")) null else value.getLong("observed_at"),
            source = if (value.isNull("source")) null else value.getString("source"),
            percentage = value.numberOrNull("percentage"),
            distanceMeters = value.numberOrNull("distance_meters"),
            batteryPercent = value.numberOrNull("battery_percent"),
            batteryVoltage = value.numberOrNull("battery_voltage"),
            highestTemperatureC = value.numberOrNull("highest_temperature_c"),
            temperatureSource = if (value.isNull("temperature_source")) null else value.getString("temperature_source"),
            imperialDistance = value.getBoolean("imperial_distance"),
            imperialTemperature = value.getBoolean("imperial_temperature"),
            status = if (value.isNull("status")) null else value.getString("status"),
            footpadLeft = value.getString("footpad_left"),
            footpadRight = value.getString("footpad_right"),
            packageAction = value.optJSONObject("package_action")?.let {
                val generation = it.getLong("generation")
                val enabled = it.getBoolean("enabled")
                previous?.takeIf { state -> state.generation == value.getLong("generation") }
                    ?.packageAction?.takeIf { action -> action.generation == generation && action.enabled == enabled }
                    ?: PackageAction(generation, enabled)
            },
        )

        private fun JSONObject.numberOrNull(key: String): Double? =
            if (isNull(key)) null else getDouble(key).takeIf { it.isFinite() }
    }
}
