package com.arteknik.app

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/** Meminjamkan berkas invoice ke aplikasi yang dipilih di menu bagikan, misalnya WhatsApp. Hanya bisa dibaca lewat izin per berkas. */
class InvoiceProvider : ContentProvider() {
    override fun onCreate() = true

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor =
        ParcelFileDescriptor.open(file(context!!, uri.lastPathSegment), ParcelFileDescriptor.MODE_READ_ONLY)

    override fun getType(uri: Uri) = if (uri.lastPathSegment?.endsWith(".pdf") == true) "application/pdf" else "image/jpeg"

    override fun query(uri: Uri, projection: Array<String>?, selection: String?, args: Array<String>?, sort: String?): Cursor {
        val file = file(context!!, uri.lastPathSegment)
        val values = mapOf(OpenableColumns.DISPLAY_NAME to file.name, OpenableColumns.SIZE to file.length())
        val columns = (projection ?: values.keys.toTypedArray()).filter { it in values }
        return MatrixCursor(columns.toTypedArray()).apply { addRow(columns.map { values[it] }) }
    }

    override fun insert(uri: Uri, values: ContentValues?) = null
    override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<String>?) = 0
    override fun delete(uri: Uri, selection: String?, args: Array<String>?) = 0

    companion object {
        private fun file(context: Context, name: String?): File {
            if (name == null || !name.matches(Regex("INV-[0-9]+\\.(jpg|pdf)"))) throw FileNotFoundException("Nama invoice tidak sah")
            return File(File(context.cacheDir, "invoice").apply { mkdirs() }, name)
        }

        fun write(context: Context, name: String, bytes: ByteArray): Uri {
            file(context, name).writeBytes(bytes)
            return Uri.parse("content://${context.packageName}.invoice/$name")
        }
    }
}
