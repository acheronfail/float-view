package fail.acheron.floatview.notifications

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import fail.acheron.floatview.R
import fail.acheron.floatview.ui.MainActivity

/** Independent of the foreground service's ride controls and channel. */
internal class AnnouncementNotifications(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)
    companion object { const val CHANNEL = "ride_announcements" }

    enum class Kind(val id: Int, val title: String) {
        EVENT(1, "Ride alert"),
        BATTERY(2, "Battery warning"),
        TEMPERATURE(3, "High temperature"),
    }

    fun clearWarnings() {
        show(Kind.BATTERY, null)
        show(Kind.TEMPERATURE, null)
    }

    fun show(kind: Kind, body: String?) {
        // Permission or service failures must not interrupt the OS effect loop.
        runCatching {
            val warning = kind != Kind.EVENT
            if (body == null) {
                manager.cancel(CHANNEL, kind.id)
                return
            }
            if (!manager.areNotificationsEnabled()) return
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, "Ride alerts", NotificationManager.IMPORTANCE_DEFAULT)
                    .apply { setSound(null, null) }
            )
            val open = PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE
            )
            val notification = Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_ride_notification)
                .setContentTitle(kind.title)
                .setContentText(body)
                .setStyle(Notification.BigTextStyle().bigText(body))
                .setContentIntent(open)
                .setOnlyAlertOnce(warning)
                .setOngoing(warning)
                .setAutoCancel(!warning)
                .apply { if (!warning) setTimeoutAfter(30_000) }
                .build()
            manager.notify(CHANNEL, kind.id, notification)
        }
    }
}
