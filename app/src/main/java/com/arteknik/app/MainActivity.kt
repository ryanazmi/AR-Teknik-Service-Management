package com.arteknik.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Base64
import android.view.View
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.Toast
import java.io.IOException

private const val HOME = "file:///android_asset/index.html"
private const val SAVE_FILE = 1
private const val PICK_FILE = 2
private const val NOTIFICATIONS = 3

/** Membungkus aplikasi web di folder web/ dan memberinya penyimpanan, pengingat, dan akses berkas. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var topBar: View
    private lateinit var bottomBar: View
    private var pendingFile: String? = null
    private var picker: ValueCallback<Array<Uri>>? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Reminder.createChannel(this)
        topBar = View(this)
        bottomBar = View(this).apply { setBackgroundColor(Color.WHITE) }
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            // Hanya halaman bawaan yang dimuat di sini, tautan lain dibuka di luar, jadi jembatan ini tidak terlihat situs lain.
            addJavascriptInterface(Bridge(), "Android")
            webViewClient = Links()
            webChromeClient = Files()
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(topBar, LinearLayout.LayoutParams.MATCH_PARENT, 0)
            addView(web, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
            addView(bottomBar, LinearLayout.LayoutParams.MATCH_PARENT, 0)
        }
        // Mulai Android 15 aplikasi digambar di balik bilah sistem dan papan ketik.
        @Suppress("DEPRECATION")
        root.setOnApplyWindowInsetsListener { _, insets ->
            topBar.layoutParams = topBar.layoutParams.apply { height = insets.systemWindowInsetTop }
            bottomBar.layoutParams = bottomBar.layoutParams.apply { height = insets.systemWindowInsetBottom }
            root.setPadding(insets.systemWindowInsetLeft, 0, insets.systemWindowInsetRight, 0)
            insets.consumeSystemWindowInsets()
        }
        setContentView(root)
        if (Build.VERSION.SDK_INT >= 35) {
            val light = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance(light, light)
        }
        web.loadUrl(HOME + (page(intent)?.let { "#/$it" } ?: ""))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        page(intent)?.let { run("location.hash = '#/$it'") }
    }

    /** Activity ini bisa dibuka aplikasi lain, jadi halaman yang diminta diperiksa bentuknya. */
    private fun page(intent: Intent) = intent.getStringExtra(EXTRA_PAGE)?.takeIf { it.matches(Regex("[a-z]+/[0-9]+")) }

    private fun run(script: String, onResult: (String) -> Unit = {}) = web.evaluateJavascript(script, onResult)

    override fun onResume() {
        super.onResume()
        // Status terlambat dan izin notifikasi bisa berubah selama aplikasi di latar belakang.
        run("window.resumed && resumed()")
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    @Deprecated("Dipakai karena enableOnBackInvokedCallback dimatikan di manifes")
    override fun onBackPressed() = run("window.closeOverlay ? closeOverlay() : false") { closed ->
        if (closed != "true") if (web.canGoBack()) web.goBack() else finish()
    }

    @Deprecated("Cukup untuk dua pemilih berkas tanpa menambah pustaka")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        val uri = data?.data?.takeIf { resultCode == RESULT_OK }
        if (requestCode == PICK_FILE) {
            picker?.onReceiveValue(if (uri == null) null else arrayOf(uri))
            picker = null
        } else if (requestCode == SAVE_FILE) {
            val text = pendingFile
            pendingFile = null
            if (uri == null) return
            val saved = text != null && try {
                contentResolver.openOutputStream(uri, "wt")?.use { it.write(text.encodeToByteArray()) } != null
            } catch (e: IOException) {
                false
            }
            toast(if (saved) "Berkas tersimpan" else "Gagal menyimpan berkas, coba lagi")
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, results: IntArray) {
        if (Build.VERSION.SDK_INT < 33 || requestCode != NOTIFICATIONS) return
        // Setelah ditolak dua kali Android tidak menampilkan dialog lagi, hanya bisa lewat setelan.
        val denied = results.firstOrNull() == PackageManager.PERMISSION_DENIED
        if (denied && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) openNotificationSettings()
    }

    private fun openNotificationSettings() = startActivity(
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
    )

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    @Suppress("DEPRECATION")
    private fun open(intent: Intent, requestCode: Int): Boolean = try {
        startActivityForResult(intent, requestCode)
        true
    } catch (e: ActivityNotFoundException) {
        toast("Tidak ada aplikasi untuk membuka ini")
        false
    }

    /** Dipanggil dari web/app.js, di luar main thread. */
    private inner class Bridge {
        private val store = Store(applicationContext)

        @JavascriptInterface
        fun load(name: String): String? = store.load(name)

        @JavascriptInterface
        fun save(name: String, text: String): Boolean = store.save(name, text)

        @JavascriptInterface
        fun setReminders(json: String) = Reminder.replaceAll(applicationContext, json)

        @JavascriptInterface
        fun notificationsOn(): Boolean = getSystemService(NotificationManager::class.java).areNotificationsEnabled()

        @JavascriptInterface
        fun askNotifications() = runOnUiThread {
            val granted = Build.VERSION.SDK_INT < 33 ||
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            if (granted) openNotificationSettings() else requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), NOTIFICATIONS)
        }

        @JavascriptInterface
        @Suppress("DEPRECATION")
        fun setColor(hex: String) = runOnUiThread {
            val color = Color.parseColor(hex)
            topBar.setBackgroundColor(color)
            window.statusBarColor = color
        }

        /** Membuka menu bagikan Android untuk invoice, [base64] adalah isi berkasnya. */
        @JavascriptInterface
        fun shareFile(name: String, base64: String, type: String) {
            val uri = try {
                InvoiceProvider.write(applicationContext, name, Base64.decode(base64, Base64.DEFAULT))
            } catch (e: IOException) {
                return runOnUiThread { toast("Gagal membuat berkas, memori mungkin penuh") }
            }
            val send = Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            send.clipData = ClipData.newRawUri(name, uri)
            runOnUiThread { open(Intent.createChooser(send, "Kirim invoice"), 0) }
        }

        @JavascriptInterface
        fun saveFile(name: String, text: String, type: String) = runOnUiThread {
            pendingFile = text
            open(
                Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name),
                SAVE_FILE,
            )
        }
    }

    private inner class Links : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.scheme == "https") open(Intent(Intent.ACTION_VIEW, request.url), 0)
            return true
        }
    }

    private inner class Files : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            picker?.onReceiveValue(null)
            picker = callback
            // Banyak pengelola berkas tidak mengenali tipe .json, jadi isinya diperiksa di web.
            val opened = open(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_FILE)
            if (!opened) picker = null
            return opened
        }
    }
}
