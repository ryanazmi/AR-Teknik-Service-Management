package com.arteknik.app

import android.app.AlarmManager
import android.app.Application
import android.app.NotificationManager
import android.content.Intent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.LocalDateTime
import java.time.ZoneId

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AppTest {
    private val app: Application get() = RuntimeEnvironment.getApplication()
    private val alarms get() = shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms
    private val notifications get() = shadowOf(app.getSystemService(NotificationManager::class.java))

    private fun reminder(id: Int, at: LocalDateTime) =
        """{"id":$id,"at":"${at.withNano(0)}","title":"Servis AC: Budi","text":"Cuci AC","page":"servis/$id"}"""

    private fun receive(intent: Intent) = ReminderReceiver().onReceive(app, intent)

    @Test fun `data tersimpan dan terbaca kembali`() {
        val store = Store(app)
        assertNull(store.load("arteknik"))
        assertTrue(store.save("arteknik", "satu"))
        assertTrue(store.save("arteknik", "Rp é 你"))
        assertEquals("Rp é 你", Store(app).load("arteknik"))
        // Gagal menulis harus dilaporkan dan tidak merusak data lama.
        val blocker = java.io.File(app.filesDir, "arteknik.json.tmp").apply { mkdir() }
        assertEquals(false, store.save("arteknik", "hilang"))
        blocker.delete()
        assertEquals("Rp é 你", store.load("arteknik"))
        assertThrows(IllegalArgumentException::class.java) { store.load("../rahasia") }
    }

    @Test fun `daftar baru menggantikan alarm lama pada waktu yang tepat`() {
        val at = LocalDateTime.now().plusDays(1).withNano(0)
        Reminder.replaceAll(app, "[${reminder(1, at)},${reminder(2, at)}]")
        assertEquals(2, alarms.size)
        Reminder.replaceAll(app, "[${reminder(2, at.plusHours(1))}]")
        assertEquals(listOf(at.plusHours(1).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()), alarms.map { it.triggerAtMs })
        Reminder.replaceAll(app, "[]")
        assertEquals(0, alarms.size)
    }

    @Test fun `pengingat berbunyi sekali dan yang lain dipasang lagi setelah HP menyala`() {
        val now = LocalDateTime.now()
        Reminder.replaceAll(app, "[${reminder(1, now)},${reminder(2, now.plusDays(1))}]")
        receive(Intent(app, ReminderReceiver::class.java).putExtra("id", 1))
        val shown = notifications.getNotification(1)
        assertEquals("Servis AC: Budi", shown.extras.getString("android.title"))
        assertEquals("servis/1", shadowOf(shown.contentIntent).savedIntent.getStringExtra(EXTRA_PAGE))
        receive(Intent(app, ReminderReceiver::class.java).putExtra("id", 99))
        assertEquals(1, notifications.size())

        alarms.toList().forEach { app.getSystemService(AlarmManager::class.java).cancel(it.operation!!) }
        assertEquals(0, alarms.size)
        receive(Intent(Intent.ACTION_BOOT_COMPLETED))
        assertEquals(1, alarms.size)
    }

    @Test fun `notifikasi membuka halamannya dan permintaan aneh diabaikan`() {
        fun url(page: String?) = Robolectric.buildActivity(MainActivity::class.java, Intent().putExtra(EXTRA_PAGE, page)).setup().get()
            .let { shadowOf(it.window.decorView.findWebView()).lastLoadedUrl }
        assertEquals("file:///android_asset/index.html#/servis/12", url("servis/12"))
        assertEquals("file:///android_asset/index.html", url("x';alert(1)//"))
        assertEquals("file:///android_asset/index.html", url(null))
    }

    @Test fun `invoice bisa dibaca aplikasi lain dan nama aneh ditolak`() {
        Robolectric.setupContentProvider(InvoiceProvider::class.java, "com.arteknik.app.invoice")
        val uri = InvoiceProvider.write(app, "INV-0131.pdf", byteArrayOf(1, -1, 3))
        assertEquals(listOf<Byte>(1, -1, 3), app.contentResolver.openInputStream(uri)!!.use { it.readBytes() }.toList())
        assertEquals("application/pdf", app.contentResolver.getType(uri))
        app.contentResolver.query(uri, null, null, null, null)!!.use {
            it.moveToFirst()
            assertEquals("INV-0131.pdf", it.getString(0))
            assertEquals(3, it.getLong(1))
        }
        assertThrows(java.io.FileNotFoundException::class.java) { InvoiceProvider.write(app, "../files/arteknik.json", byteArrayOf()) }
    }

    @Test fun `tombol kirim membuka menu bagikan dengan berkasnya`() {
        val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        val bridge = shadowOf(activity.window.decorView.findWebView()).getJavascriptInterface("Android")
        bridge.javaClass.getMethod("shareFile", String::class.java, String::class.java, String::class.java)
            .apply { isAccessible = true }.invoke(bridge, "INV-0131.jpg", "Af8D", "image/jpeg")
        @Suppress("DEPRECATION")
        val send = shadowOf(activity).nextStartedActivity.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)!!
        assertEquals("image/jpeg", send.type)
        assertEquals("content://com.arteknik.app.invoice/INV-0131.jpg", send.clipData!!.getItemAt(0).uri.toString())
        assertTrue(send.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertEquals(listOf<Byte>(1, -1, 3), java.io.File(app.cacheDir, "invoice/INV-0131.jpg").readBytes().toList())
    }

    @Test fun `isi aplikasi web ikut terpaket`() {
        val files = app.assets.list("")!!.toList()
        assertTrue(files.containsAll(listOf("index.html", "app.js", "invoice.js", "logic.js", "style.css")))
        assertTrue("test.js" !in files)
    }

    private fun View.findWebView(): WebView? = this as? WebView
        ?: (this as? ViewGroup)?.let { g -> (0 until g.childCount).firstNotNullOfOrNull { g.getChildAt(it).findWebView() } }
}
