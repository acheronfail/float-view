package fail.acheron.floatview.notifications

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.res.Configuration
import androidx.core.graphics.toColorInt
import android.os.Build
import android.os.Bundle
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.TtsSpan
import android.text.style.StyleSpan
import android.graphics.Typeface
import fail.acheron.floatview.R

internal fun buildRideNotification(
    context: Context,
    channel: String,
    model: RideNotification,
    open: PendingIntent,
    stop: PendingIntent,
    dismiss: PendingIntent,
    allowPromotion: Boolean = true,
    controlIntent: (token: String, cancel: Boolean) -> PendingIntent,
): Notification {
    val control = model.control
    val confirming = control?.confirmUntil != null
    val title = context.getString(when {
        confirming -> R.string.ride_disable_title
        model.recording -> R.string.logging_notification_title
        else -> R.string.ride_notification_title
    })
    val loadTitle = context.getString(if (model.status == null) R.string.ride_notification_load else R.string.ride_notification_board)
    val live = model.generation != null && !model.stale
    val text = when {
        confirming -> context.getString(R.string.ride_disable_warning)
        model.generation == null -> context.getString(R.string.ride_notification_waiting_connection)
        model.stale -> context.getString(R.string.ride_notification_waiting_telemetry)
        else -> context.getString(R.string.ride_notification_summary, loadTitle, model.load, model.temperature)
    }
    val dark = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    // Standard styled text keeps the system layout and promotion eligibility.
    val content = SpannableStringBuilder()
    if (live && !confirming) {
        for ((index, pad) in listOf(model.footpadLeft, model.footpadRight).withIndex()) {
            val color = when (pad) {
                "active" -> if (dark) "#6ee7b7" else "#047857"
                "warning" -> if (dark) "#fda4af" else "#be123c"
                else -> if (dark) "#94a3b8" else "#64748b"
            }
            val start = content.length
            content.append(if (index == 0) "◖" else "◗")
            content.setSpan(ForegroundColorSpan(color.toColorInt()), start, content.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            val label = when (pad) {
                "active" -> "enabled"
                "warning" -> "disabled while moving"
                else -> "disabled"
            }
            content.setSpan(TtsSpan.TextBuilder("${if (index == 0) "Left" else "Right"} footpad $label")
                .build(), start, content.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        content.append(" · ")
        fun row(label: String, value: String, detail: String? = null) {
            val start = content.length
            content.append(label)
            content.setSpan(StyleSpan(Typeface.BOLD), start, content.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            content.append(" ").append(value)
            detail?.let { content.append(" · ").append(it) }
        }
        val loadSource = when (model.source) {
            "duty" -> context.getString(R.string.ride_notification_source_duty)
            "motor" -> context.getString(R.string.ride_notification_source_motor)
            "battery" -> context.getString(R.string.ride_notification_source_battery)
            else -> null
        }
        row(loadTitle, model.load, loadSource)
        content.append("\n")
        row(context.getString(R.string.ride_notification_distance), model.distance)
        content.append("\n")
        row(context.getString(R.string.ride_notification_battery), model.battery)
        content.append("\n")
        val temperatureStart = content.length
        // Keep the reading in the system foreground. Only the thermometer carries colour;
        // promoted surfaces may simplify spans to the system palette.
        val iconStart = content.length
        content.append("🌡\uFE0E")
        model.temperatureColor?.let {
            content.setSpan(ForegroundColorSpan(it), iconStart, content.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        content.append(" ")
        row(context.getString(R.string.ride_notification_temperature), model.temperature, model.temperatureSource)
        content.setSpan(TtsSpan.TextBuilder(context.getString(
            R.string.ride_notification_temperature_accessibility,
            model.temperatureSource ?: context.getString(R.string.ride_notification_temperature_sensor),
            if (model.temperature == "—") context.getString(R.string.ride_notification_unavailable) else model.temperature,
        )).build(), temperatureStart, content.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    } else {
        content.append(text)
    }
    val builder = Notification.Builder(context, channel)
        .setSmallIcon(R.drawable.ic_ride_notification)
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(Notification.BigTextStyle().bigText(content))
        .setContentIntent(open)
        .setDeleteIntent(dismiss)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setShowWhen(false)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setCategory(Notification.CATEGORY_SERVICE)
    if (control != null) {
        fun addControl(label: Int, cancel: Boolean = false) {
            val action = Notification.Action.Builder(null, context.getString(label), controlIntent(control.token, cancel))
            // Authentication collapses the shade even when already unlocked.
            // Keep the warning and cancellation in place until a write is requested.
            if (Build.VERSION.SDK_INT >= 31 && control.submits && !cancel) action.setAuthenticationRequired(true)
            builder.addAction(action.build())
        }
        if (confirming) {
            addControl(R.string.ride_cancel, cancel = true)
            addControl(R.string.ride_confirm)
        } else {
            addControl(if (control.action.enabled) R.string.ride_enable else R.string.ride_disable)
        }
    }
    builder.addAction(Notification.Action.Builder(null, context.getString(R.string.logging_notification_stop), stop).build())
    // Match the gauge hue through the system notification accent; Android owns
    // the text/chip styling. Colorized/custom layouts are ineligible for promotion.
    val accent = when (model.source) {
        "duty" -> if (dark) "#fcd34d" else "#946c00"
        "motor" -> if (dark) "#fda4af" else "#be123c"
        "battery" -> if (dark) "#6ee7b7" else "#047857"
        else -> null
    }
    accent?.let { builder.setColor(it.toColorInt()) }
    if (Build.VERSION.SDK_INT >= 36) {
        // Documented EXTRA_REQUEST_PROMOTED_ONGOING works with compileSdk 36;
        // the convenience setter is only available in SDK 36.1.
        builder.addExtras(Bundle().apply {
            putBoolean("android.requestPromotedOngoing", allowPromotion && model.generation != null && !model.stale)
        })
        builder.setShortCriticalText(model.chip)
    }
    return builder.build()
}
