package expo.modules.metronusagestats

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import java.io.ByteArrayOutputStream

internal object BackupReader {
  private const val MAX_BACKUP_BYTES = 32 * 1024 * 1024

  fun readBackupText(context: Context, documentUri: String, maxBytes: Int): String {
    val uri = Uri.parse(documentUri)
    require(uri.scheme == ContentResolver.SCHEME_CONTENT) { "Select a backup through Android Files." }
    val limit = maxBytes.coerceIn(1, MAX_BACKUP_BYTES)
    val input = context.contentResolver.openInputStream(uri)
      ?: throw IllegalArgumentException("Could not open this Metron backup.")

    return input.use { stream ->
      val buffer = ByteArray(64 * 1024)
      val result = ByteArrayOutputStream()
      while (true) {
        val bytesRead = stream.read(buffer, 0, minOf(buffer.size, limit - result.size() + 1))
        if (bytesRead < 0) break
        require(result.size() + bytesRead <= limit) { "This Metron backup exceeds 32 MiB." }
        result.write(buffer, 0, bytesRead)
      }
      result.toString(Charsets.UTF_8.name())
    }
  }
}
