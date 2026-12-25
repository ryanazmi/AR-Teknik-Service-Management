package com.arteknik.app

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

/** Penyimpanan teks bernama. Isi ditulis ke berkas sementara dulu, jadi data lama tetap utuh bila HP mati saat menulis. */
class Store(private val context: Context) {
    private fun file(name: String): File {
        require(name.matches(Regex("[a-z-]+"))) { "Nama data tidak sah: $name" }
        return File(context.filesDir, "$name.json")
    }

    /** Berkas yang ada tapi gagal dibaca menjadi galat, bukan dianggap kosong lalu ditimpa. */
    fun load(name: String): String? = synchronized(lock) { file(name).let { if (it.exists()) it.readText() else null } }

    // AtomicFile bawaan Android tidak dipakai karena kegagalan mengganti berkas lama tidak dilaporkannya.
    fun save(name: String, text: String): Boolean = synchronized(lock) {
        val file = file(name)
        val temp = File(file.path + ".tmp")
        try {
            FileOutputStream(temp).use {
                it.write(text.encodeToByteArray())
                it.fd.sync()
            }
            Files.move(temp.toPath(), file.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
            true
        } catch (e: IOException) {
            false
        }
    }

    private companion object {
        val lock = Any()
    }
}
