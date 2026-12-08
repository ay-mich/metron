package expo.modules.metronusagestats

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap

internal data class AppMetadata(
  val appName: String,
  val isSystemApp: Boolean,
  val isLaunchable: Boolean,
  val category: String,
  val iconUri: String?,
  val available: Boolean = true
)

internal object AppMetadataResolver {
  private const val CACHE_TTL_MS = 5 * 60_000L

  internal data class CachedEntry(
    val metadata: AppMetadata,
    val iconFile: File?,
    val expiresAtMs: Long,
  )

  private val sharedCache = ConcurrentHashMap<String, CachedEntry>()

  internal fun iconCacheFile(context: Context, packageName: String): File {
    val iconDir = File(context.cacheDir, "app_icons")
    val safeName = packageName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
    return File(iconDir, "$safeName.png")
  }

  internal fun isCacheEntryValid(entry: CachedEntry?, nowMs: Long): Boolean {
    if (entry == null || nowMs >= entry.expiresAtMs) return false
    val iconFile = entry.iconFile ?: return true
    return iconFile.exists() && iconFile.length() > 0L
  }

  internal fun clearCache() {
    sharedCache.clear()
  }

  internal fun resolveWithSharedCache(
    packageName: String,
    nowMs: Long = System.currentTimeMillis(),
    cache: ConcurrentHashMap<String, CachedEntry> = sharedCache,
    loader: () -> Pair<AppMetadata, File?>,
  ): AppMetadata {
    val existing = cache[packageName]
    if (isCacheEntryValid(existing, nowMs)) {
      return existing!!.metadata
    }
    val (loaded, iconFile) = loader()
    cache[packageName] = CachedEntry(
      metadata = loaded,
      iconFile = iconFile,
      expiresAtMs = nowMs + CACHE_TTL_MS,
    )
    return loaded
  }

  fun resolveMetadata(
    context: Context,
    packageManager: PackageManager,
    packageName: String,
    nowMs: Long = System.currentTimeMillis(),
  ): AppMetadata {
    return resolveWithSharedCache(packageName, nowMs) {
      try {
        val info = packageManager.getApplicationInfoCompat(packageName)
        val appName = packageManager.getApplicationLabel(info).toString()
        val systemFlags = ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP
        val isSystem = (info.flags and systemFlags) != 0
        val isLaunchable = packageManager.getLaunchIntentForPackage(packageName) != null
        val category = resolveCategory(info)
        val outFile = iconCacheFile(context, packageName)
        val iconUri = resolveIconUri(packageManager, info, outFile)
        AppMetadata(appName, isSystem, isLaunchable, category, iconUri) to (if (iconUri != null) outFile else null)
      } catch (_: PackageManager.NameNotFoundException) {
        AppMetadata(packageName, false, false, "Other", null, available = false) to null
      }
    }
  }

  private fun resolveCategory(info: ApplicationInfo): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return "Other"
    }
    return when (info.category) {
      ApplicationInfo.CATEGORY_SOCIAL -> "Social"
      ApplicationInfo.CATEGORY_VIDEO -> "Video"
      ApplicationInfo.CATEGORY_AUDIO -> "Audio"
      ApplicationInfo.CATEGORY_GAME -> "Games"
      ApplicationInfo.CATEGORY_PRODUCTIVITY -> "Productivity"
      ApplicationInfo.CATEGORY_NEWS -> "News"
      ApplicationInfo.CATEGORY_MAPS -> "Navigation"
      ApplicationInfo.CATEGORY_IMAGE -> "Photo & Design"
      ApplicationInfo.CATEGORY_ACCESSIBILITY -> "Utilities"
      else -> "Other"
    }
  }

  private fun resolveIconUri(
    packageManager: PackageManager,
    info: ApplicationInfo,
    outFile: File,
  ): String? {
    return try {
      val iconDir = outFile.parentFile
      if (iconDir != null && !iconDir.exists()) {
        iconDir.mkdirs()
      }
      if (outFile.exists() && outFile.length() > 0L) {
        return outFile.toURI().toString()
      }
      val drawable = packageManager.getApplicationIcon(info)
      val bitmap = drawableToBitmap(drawable, 96)
      FileOutputStream(outFile).use { stream ->
        bitmap.compress(Bitmap.CompressFormat.PNG, 90, stream)
      }
      outFile.toURI().toString()
    } catch (_: Exception) {
      null
    }
  }

  private fun drawableToBitmap(drawable: Drawable, sizePx: Int): Bitmap {
    if (drawable is BitmapDrawable && drawable.bitmap != null) {
      return Bitmap.createScaledBitmap(drawable.bitmap, sizePx, sizePx, true)
    }
    val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawable.setBounds(0, 0, sizePx, sizePx)
    drawable.draw(canvas)
    return bitmap
  }

  private fun PackageManager.getApplicationInfoCompat(packageName: String): ApplicationInfo {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0))
    } else {
      @Suppress("DEPRECATION")
      getApplicationInfo(packageName, 0)
    }
  }
}
