package com.arteknik.app

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId

private const val CHANNEL = "maintenance"
private const val FILE = "reminders"
private const val EXTRA_ID = "id"
const val EXTRA_PAGE = "page"

/** Pengingat dihitung di web (logic.js), lalu disimpan di sini supaya tetap berbunyi saat aplikasi tertutup. */
object Reminder {
    /** Mengganti seluruh daftar. Bentuk [json]: [{id, at: "2027-01-31T08:00", title, text, page}]. */
    @Synchronized
    fun replaceAll(context: Context, json: String) {
        val list = JSONArray(json)
        read(context).forEach { alarms(context).cancel(alarmIntent(context, it.getInt("id"))) }
        if (Store(context).save(FILE, list.toString())) scheduleAll(context)
    }

    /** Pengingat yang waktunya lewat saat HP mati langsung berbunyi. */
    @Synchronized
    fun scheduleAll(context: Context) = read(context).forEach { r ->
        val intent = alarmIntent(context, r.getInt("id"))
        val at = LocalDateTime.parse(r.getString("at")).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        // Di Android 12 izin alarm tepat waktu bisa dicabut pengguna.
        if (Build.VERSION.SDK_INT < 31 || alarms(context).canScheduleExactAlarms()) {
            alarms(context).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        } else {
            alarms(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        }
    }

    /** Tiap pengingat hanya berbunyi sekali, jadi dihapus dari daftar. */
    @Synchronized
    fun fire(context: Context, id: Int) {
        val (due, rest) = read(context).partition { it.getInt("id") == id }
        val r = due.firstOrNull() ?: return
        Store(context).save(FILE, JSONArray(rest).toString())
        notify(context, r)
    }

    fun createChannel(context: Context) = notifications(context)
        .createNotificationChannel(NotificationChannel(CHANNEL, "Pengingat servis", NotificationManager.IMPORTANCE_HIGH))

    private fun notify(context: Context, r: JSONObject) {
        createChannel(context)
        val id = r.getInt("id")
        val open = Intent(context, MainActivity::class.java).putExtra(EXTRA_PAGE, r.getString("page"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val notification = Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_build)
            .setColor(context.getColor(R.color.brand))
            .setContentTitle(r.getString("title"))
            .setContentText(r.getString("text"))
            .setStyle(Notification.BigTextStyle().bigText(r.getString("text")))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(
                PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            )
            .build()
        notifications(context).notify(id, notification)
    }

    private fun read(context: Context): List<JSONObject> {
        val list = JSONArray(Store(context).load(FILE) ?: "[]")
        return List(list.length(), list::getJSONObject)
    }

    private fun alarms(context: Context) = context.getSystemService(AlarmManager::class.java)
    private fun notifications(context: Context) = context.getSystemService(NotificationManager::class.java)

    private fun alarmIntent(context: Context, id: Int) = PendingIntent.getBroadcast(
        context, id, Intent(context, ReminderReceiver::class.java).putExtra(EXTRA_ID, id),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        // Alarm hilang saat HP mati atau aplikasi diperbarui, dan jamnya bergeser saat zona waktu berganti.
        if (intent.action != null) Reminder.scheduleAll(context) else Reminder.fire(context, intent.getIntExtra(EXTRA_ID, 0))
    }
}
