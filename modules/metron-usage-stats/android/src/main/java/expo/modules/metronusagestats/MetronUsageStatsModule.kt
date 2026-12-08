package expo.modules.metronusagestats

import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

internal data class UsageStatsBucket(
  val packageName: String,
  val firstTimeStamp: Long,
  val lastTimeStamp: Long,
  val lastTimeUsed: Long,
  val totalTimeInForeground: Long,
)

internal fun selectDailyBuckets(
  rawStats: List<UsageStatsBucket>,
  startMs: Long,
  endMs: Long,
): Pair<List<UsageStatsBucket>, Boolean> {
  val primaryBucketStats = rawStats.filter {
    it.firstTimeStamp >= startMs - 3_600_000L && it.firstTimeStamp < endMs
  }
  if (primaryBucketStats.isNotEmpty()) {
    return primaryBucketStats to true
  }
  val overlappingFallback = rawStats.filter {
    it.lastTimeStamp > startMs &&
      it.firstTimeStamp < endMs &&
      it.lastTimeUsed in startMs..endMs
  }
  return overlappingFallback to false
}

class MetronUsageStatsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MetronUsageStats")

    Function("hasUsageAccess") {
      return@Function hasUsageAccess()
    }

    Function("openUsageAccessSettings") {
      openUsageAccessSettings()
    }

    AsyncFunction("getUsageStatsAsync") { startMs: Double, endMs: Double ->
      return@AsyncFunction getUsageStats(startMs.toLong(), endMs.toLong())
    }

    AsyncFunction("getUsageEventsSummaryAsync") { startMs: Double, endMs: Double ->
      return@AsyncFunction UsageEventsAggregator.summarize(
        context,
        startMs.toLong(),
        endMs.toLong(),
        hasUsageAccess()
      )
    }

    AsyncFunction("readBackupTextAsync") { documentUri: String, maxBytes: Int ->
      BackupReader.readBackupText(context, documentUri, maxBytes)
    }
  }

  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  @Suppress("DEPRECATION")
  private fun hasUsageAccess(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
    } else {
      appOps.checkOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun openUsageAccessSettings() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      try {
        val packageIntent = Intent(
          Settings.ACTION_USAGE_ACCESS_SETTINGS,
          Uri.fromParts("package", context.packageName, null)
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(packageIntent)
        return
      } catch (_: ActivityNotFoundException) {
        // Fall back to the top-level Usage Access settings screen.
      }
    }

    try {
      val fallbackIntent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(fallbackIntent)
    } catch (_: ActivityNotFoundException) {
      // Ignore if the device has no Usage Access settings activity.
    }
  }

  private fun getUsageStats(startMs: Long, endMs: Long): List<Map<String, Any?>> {
    if (!hasUsageAccess() || endMs <= startMs) {
      return emptyList()
    }

    val usageStatsManager =
      context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val packageManager = context.packageManager
    val rawStats = (usageStatsManager.queryUsageStats(
      UsageStatsManager.INTERVAL_DAILY,
      startMs,
      endMs
    ) ?: throw IllegalStateException("Android usage totals are temporarily unavailable."))
      .filter { it.totalTimeInForeground > 0 }
      .map {
        UsageStatsBucket(
          packageName = it.packageName,
          firstTimeStamp = it.firstTimeStamp,
          lastTimeStamp = it.lastTimeStamp,
          lastTimeUsed = it.lastTimeUsed,
          totalTimeInForeground = it.totalTimeInForeground,
        )
      }

    val (chosenStats, isPrimary) = selectDailyBuckets(rawStats, startMs, endMs)

    return chosenStats
      .groupBy { it.packageName }
      .map { (packageName, packageStats) ->
        val durationMs = if (isPrimary) {
          packageStats.sumOf { it.totalTimeInForeground }
        } else {
          packageStats.maxOfOrNull { it.totalTimeInForeground } ?: 0L
        }
        val lastUsedAt = packageStats.maxOfOrNull { it.lastTimeUsed } ?: 0L
        val meta = AppMetadataResolver.resolveMetadata(context, packageManager, packageName)
        mapOf(
          "packageName" to packageName,
          "appName" to meta.appName,
          "durationMs" to durationMs.toDouble(),
          "openCount" to 0.0,
          "longestSessionMs" to 0.0,
          "quickSessions" to 0.0,
          "shortSessions" to 0.0,
          "mediumSessions" to 0.0,
          "deepSessions" to 0.0,
          "gatewayOpens" to 0.0,
          "morningMs" to 0.0,
          "bgServiceMs" to 0.0,
          "lastUsedAt" to lastUsedAt.takeIf { it > 0 }?.toDouble(),
          "isSystemApp" to meta.isSystemApp,
          "isLaunchable" to meta.isLaunchable,
          "category" to meta.category,
          "iconUri" to meta.iconUri,
          "metadataAvailable" to meta.available,
          "source" to "usage_stats"
        )
      }
      .sortedByDescending { it["durationMs"] as Double }
  }
}
