package expo.modules.metronusagestats

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import java.util.Calendar
import java.util.TimeZone

internal enum class NormalizedEventType {
  SCREEN_INTERACTIVE,
  SCREEN_NON_INTERACTIVE,
  KEYGUARD_HIDDEN,
  FOREGROUND_SERVICE_START,
  FOREGROUND_SERVICE_STOP,
  FOREGROUND,
  BACKGROUND,
  SCREEN_INACTIVE,
}

internal data class RawUsageEvent(
  val timestamp: Long,
  val eventType: NormalizedEventType,
  val packageName: String?,
  val className: String? = null,
)

internal data class AggregatedAppMetrics(
  val packageName: String,
  val durationMs: Long,
  val openCount: Int,
  val longestSessionMs: Long,
  val quickSessions: Int,
  val shortSessions: Int,
  val mediumSessions: Int,
  val deepSessions: Int,
  val gatewayOpens: Int,
  val morningMs: Long,
  val bgServiceMs: Long,
  val lastUsedAt: Long?,
)

internal data class AggregatedHourlyMetric(
  val hour: Int,
  val packageName: String,
  val durationMs: Long,
  val openCount: Int,
)

internal data class AggregatedTransition(
  val fromPackage: String,
  val toPackage: String,
  val count: Int,
)

internal data class AggregatedDeviceMetrics(
  val screenOpenCount: Int,
  val unlockCount: Int,
  val appSwitchCount: Int,
  val firstActiveAt: Long?,
  val lastActiveAt: Long?,
  val longestSessionMs: Long,
  val longestBreakMs: Long,
  val lateNightMs: Long,
)

internal data class AggregatedEventsResult(
  val apps: List<AggregatedAppMetrics>,
  val hourly: List<AggregatedHourlyMetric>,
  val transitions: List<AggregatedTransition>,
  val device: AggregatedDeviceMetrics,
)

internal object UsageEventsAggregator {
  private fun emptySummary(): Map<String, Any?> = mapOf(
    "apps" to emptyList<Map<String, Any?>>(),
    "hourly" to emptyList<Map<String, Any?>>(),
    "transitions" to emptyList<Map<String, Any?>>(),
    "device" to mapOf(
      "screenOpenCount" to 0.0,
      "unlockCount" to 0.0,
      "appSwitchCount" to 0.0,
      "firstActiveAt" to null,
      "lastActiveAt" to null,
      "longestSessionMs" to 0.0,
      "longestBreakMs" to 0.0,
      "lateNightMs" to 0.0
    )
  )

  internal fun isTransientOverlay(pkg: String): Boolean {
    val lower = pkg.lowercase()
    return lower == "com.android.systemui" ||
      lower == "android" ||
      lower.contains("permissioncontroller") ||
      lower.contains("packageinstaller")
  }

  internal fun isLauncherOrSystemNoise(pkg: String): Boolean {
    val lower = pkg.lowercase()
    return isTransientOverlay(lower) ||
      lower == "com.google.android.gms" ||
      lower.startsWith("com.google.android.gms.") ||
      lower == "com.google.android.gsf" ||
      lower.startsWith("com.google.android.gsf.") ||
      lower == "com.miui.home" ||
      lower.contains(".launcher") ||
      lower.contains("nexuslauncher") ||
      lower.contains(".inputmethod") ||
      lower.contains(".keyboard") ||
      lower.contains(".provider") ||
      lower.contains(".providers") ||
      lower.contains(".wallpaper") ||
      lower.contains(".printspooler") ||
      lower.contains(".telephony") ||
      lower.contains(".settings") ||
      lower.contains(".systemui")
  }

  internal fun aggregateEvents(
    events: Sequence<RawUsageEvent>,
    startMs: Long,
    endMs: Long,
    nowMs: Long = System.currentTimeMillis(),
    timeZone: TimeZone = TimeZone.getDefault(),
  ): AggregatedEventsResult {
    if (endMs <= startMs) {
      return AggregatedEventsResult(
        apps = emptyList(),
        hourly = emptyList(),
        transitions = emptyList(),
        device = AggregatedDeviceMetrics(0, 0, 0, null, null, 0L, 0L, 0L),
      )
    }

    val totals = mutableMapOf<String, Long>()
    val longestAppSession = mutableMapOf<String, Long>()
    val quickSessions = mutableMapOf<String, Int>()
    val shortSessions = mutableMapOf<String, Int>()
    val mediumSessions = mutableMapOf<String, Int>()
    val deepSessions = mutableMapOf<String, Int>()
    val gatewayOpens = mutableMapOf<String, Int>()
    val morningTotals = mutableMapOf<String, Long>()
    val bgServiceTotals = mutableMapOf<String, Long>()
    val activeBgServices = mutableSetOf<String>()
    val screenOffBgStart = mutableMapOf<String, Long>()
    val lastUsed = mutableMapOf<String, Long>()
    val openCounts = mutableMapOf<String, Int>()
    val lastClosedAt = mutableMapOf<String, Long>()
    val transitionCounts = mutableMapOf<Pair<String, String>, Int>()
    val hourlyTotals = mutableMapOf<Pair<Int, String>, Long>()
    val hourlyOpens = mutableMapOf<Pair<Int, String>, Int>()
    val nonNoiseSegments = mutableListOf<Triple<String, Long, Long>>()

    var screenOpenCount = 0
    var lastScreenOpenAt = 0L
    var unlockCount = 0
    var lastUnlockAt = 0L
    var awaitingGatewayUntil = 0L
    var appSwitchCount = 0
    var lastNonNoisePkg: String? = null
    var lastNonNoiseEndAt = 0L
    var isScreenOn = false

    var firstMorningActiveAt: Long? = null
    var firstAnyActiveAt: Long? = null
    var lastActiveAt: Long? = null
    var longestSessionMs = 0L
    var longestBreakMs = 0L
    var lateNightMs = 0L
    var lastDaytimeSessionEnd: Long? = null

    var activePackage: String? = null
    var activeClassName: String? = null
    var activeStartedAt = 0L

    val calendar = Calendar.getInstance(timeZone)

    fun hourOf(ts: Long): Int {
      calendar.timeInMillis = ts
      return calendar.get(Calendar.HOUR_OF_DAY)
    }

    fun recordActiveTimestamp(ts: Long) {
      if (hourOf(ts) >= 4) {
        if (firstMorningActiveAt == null || ts < firstMorningActiveAt!!) {
          firstMorningActiveAt = ts
        }
      }
      if (firstAnyActiveAt == null || ts < firstAnyActiveAt!!) {
        firstAnyActiveAt = ts
      }
    }

    fun recordHourlySegment(packageName: String, segStart: Long, segEnd: Long, countLateNight: Boolean) {
      var cursor = segStart
      while (cursor < segEnd) {
        calendar.timeInMillis = cursor
        val hour = calendar.get(Calendar.HOUR_OF_DAY)
        calendar.set(Calendar.MINUTE, 0)
        calendar.set(Calendar.SECOND, 0)
        calendar.set(Calendar.MILLISECOND, 0)
        calendar.add(Calendar.HOUR_OF_DAY, 1)
        val nextHourBoundary = minOf(calendar.timeInMillis, segEnd)
        val slice = nextHourBoundary - cursor
        if (slice > 0) {
          val key = Pair(hour, packageName)
          hourlyTotals[key] = (hourlyTotals[key] ?: 0L) + slice
          if (countLateNight && (hour >= 23 || hour < 5)) {
            lateNightMs += slice
          }
        }
        cursor = nextHourBoundary
      }
    }

    fun recordBgSlice(packageName: String, started: Long, timestamp: Long) {
      val segStart = maxOf(started, startMs)
      val segEnd = minOf(timestamp, endMs)
      if (segEnd > segStart) {
        val capped = minOf(segEnd - segStart, 3 * 60 * 60 * 1000L)
        bgServiceTotals[packageName] = (bgServiceTotals[packageName] ?: 0L) + capped
      }
    }

    fun onScreenOn(timestamp: Long) {
      if (!isScreenOn) {
        for ((pkg, started) in screenOffBgStart) {
          recordBgSlice(pkg, started, timestamp)
        }
        screenOffBgStart.clear()
      }
      isScreenOn = true
    }

    fun onScreenOff(timestamp: Long) {
      if (isScreenOn) {
        for (pkg in activeBgServices) {
          screenOffBgStart.putIfAbsent(pkg, timestamp)
        }
      }
      isScreenOn = false
    }

    fun closeActive(timestamp: Long) {
      val packageName = activePackage ?: return
      val segStart = maxOf(activeStartedAt, startMs)
      val segEnd = minOf(timestamp, endMs)
      if (segEnd > segStart) {
        val segDuration = segEnd - segStart
        val isNonNoise = !isLauncherOrSystemNoise(packageName)
        totals[packageName] = (totals[packageName] ?: 0L) + segDuration
        longestAppSession[packageName] = maxOf(longestAppSession[packageName] ?: 0L, segDuration)
        longestSessionMs = maxOf(longestSessionMs, segDuration)
        lastUsed[packageName] = maxOf(lastUsed[packageName] ?: 0L, segEnd)
        lastClosedAt[packageName] = segEnd
        recordHourlySegment(packageName, segStart, segEnd, countLateNight = isNonNoise)

        if (isNonNoise) {
          when {
            segDuration < 60_000L -> quickSessions[packageName] = (quickSessions[packageName] ?: 0) + 1
            segDuration < 5 * 60_000L -> shortSessions[packageName] = (shortSessions[packageName] ?: 0) + 1
            segDuration < 15 * 60_000L -> mediumSessions[packageName] = (mediumSessions[packageName] ?: 0) + 1
            else -> deepSessions[packageName] = (deepSessions[packageName] ?: 0) + 1
          }

          recordActiveTimestamp(segStart)
          if (lastActiveAt == null || segEnd > lastActiveAt!!) {
            lastActiveAt = segEnd
          }
          nonNoiseSegments.add(Triple(packageName, segStart, segEnd))

          lastNonNoisePkg = packageName
          lastNonNoiseEndAt = segEnd

          val startHour = hourOf(segStart)
          if (startHour in 7..22) {
            val prevEnd = lastDaytimeSessionEnd
            if (prevEnd != null && segStart > prevEnd) {
              longestBreakMs = maxOf(longestBreakMs, segStart - prevEnd)
            }
            lastDaytimeSessionEnd = maxOf(prevEnd ?: 0L, segEnd)
          }
        }
      }
      activePackage = null
      activeClassName = null
      activeStartedAt = 0L
    }

    for (event in events) {
      val timestamp = event.timestamp
      val inWindow = timestamp in startMs..endMs

      when (event.eventType) {
        NormalizedEventType.SCREEN_INTERACTIVE -> {
          onScreenOn(timestamp)
          if (inWindow && timestamp - lastScreenOpenAt >= 60_000L) {
            screenOpenCount += 1
            lastScreenOpenAt = timestamp
          }
        }
        NormalizedEventType.SCREEN_NON_INTERACTIVE -> {
          onScreenOff(timestamp)
          closeActive(timestamp)
        }
        NormalizedEventType.KEYGUARD_HIDDEN -> {
          onScreenOn(timestamp)
          if (inWindow) {
            if (timestamp - lastUnlockAt >= 60_000L) {
              unlockCount += 1
              lastUnlockAt = timestamp
              awaitingGatewayUntil = timestamp + 60_000L
              if (screenOpenCount < unlockCount) {
                screenOpenCount = unlockCount
                lastScreenOpenAt = timestamp
              }
            }
            recordActiveTimestamp(timestamp)
          }
        }
        NormalizedEventType.FOREGROUND_SERVICE_START -> {
          val pkg = event.packageName
          if (pkg != null && !isLauncherOrSystemNoise(pkg)) {
            activeBgServices.add(pkg)
            if (!isScreenOn) {
              screenOffBgStart[pkg] = timestamp
            }
          }
        }
        NormalizedEventType.FOREGROUND_SERVICE_STOP -> {
          val pkg = event.packageName
          if (pkg != null) {
            activeBgServices.remove(pkg)
            screenOffBgStart.remove(pkg)?.let { recordBgSlice(pkg, it, timestamp) }
          }
        }
        NormalizedEventType.FOREGROUND -> {
          onScreenOn(timestamp)
          val packageName = event.packageName ?: continue
          if (isTransientOverlay(packageName)) continue
          val className = event.className
          if (activePackage != packageName) {
            closeActive(timestamp)
            activePackage = packageName
            activeClassName = className
            activeStartedAt = timestamp
            val prevClosed = lastClosedAt[packageName] ?: 0L
            if (inWindow && (timestamp - prevClosed >= 30_000L)) {
              openCounts[packageName] = (openCounts[packageName] ?: 0) + 1
              val key = Pair(hourOf(timestamp), packageName)
              hourlyOpens[key] = (hourlyOpens[key] ?: 0) + 1
            }

            if (inWindow && !isLauncherOrSystemNoise(packageName)) {
              if (timestamp <= awaitingGatewayUntil) {
                gatewayOpens[packageName] = (gatewayOpens[packageName] ?: 0) + 1
                awaitingGatewayUntil = 0L
              }
              val prevPkg = lastNonNoisePkg
              if (prevPkg != null && prevPkg != packageName && (timestamp - lastNonNoiseEndAt) <= 20_000L) {
                appSwitchCount += 1
                val pair = Pair(prevPkg, packageName)
                transitionCounts[pair] = (transitionCounts[pair] ?: 0) + 1
              }
            }
          } else {
            activeClassName = className
          }
          if (inWindow) {
            lastUsed[packageName] = maxOf(lastUsed[packageName] ?: 0L, timestamp)
          }
        }
        NormalizedEventType.BACKGROUND -> {
          val packageName = event.packageName ?: continue
          val className = event.className
          if (
            activePackage == packageName &&
            (activeClassName == null || className == null || activeClassName == className)
          ) {
            closeActive(timestamp)
          }
        }
        NormalizedEventType.SCREEN_INACTIVE -> closeActive(timestamp)
      }
    }

    if (activePackage != null) {
      val isCompletedDay = endMs < nowMs - 60_000L
      val maxTailMs = 15 * 60 * 1000L
      val closeAt = if (isCompletedDay || (endMs - activeStartedAt > 2 * 60 * 60 * 1000L)) {
        minOf(endMs, activeStartedAt + maxTailMs)
      } else {
        endMs
      }
      closeActive(closeAt)
    }

    for ((pkg, started) in screenOffBgStart) {
      recordBgSlice(pkg, started, endMs)
    }
    screenOffBgStart.clear()

    val prevDaytimeEnd = lastDaytimeSessionEnd
    if (prevDaytimeEnd != null && endMs > prevDaytimeEnd && hourOf(endMs) in 7..22) {
      longestBreakMs = maxOf(longestBreakMs, endMs - prevDaytimeEnd)
    }

    val firstActiveAt = firstMorningActiveAt ?: firstAnyActiveAt
    if (firstActiveAt != null) {
      val morningEnd = firstActiveAt + 30 * 60_000L
      for ((packageName, segStart, segEnd) in nonNoiseSegments) {
        val mStart = maxOf(segStart, firstActiveAt)
        val mEnd = minOf(segEnd, morningEnd)
        if (mEnd > mStart) {
          morningTotals[packageName] = (morningTotals[packageName] ?: 0L) + (mEnd - mStart)
        }
      }
    }

    val allPackages = (totals.keys + bgServiceTotals.keys)
    val apps = allPackages
      .filter { (totals[it] ?: 0L) > 0L || (bgServiceTotals[it] ?: 0L) > 0L }
      .map { packageName ->
        AggregatedAppMetrics(
          packageName = packageName,
          durationMs = totals[packageName] ?: 0L,
          openCount = openCounts[packageName] ?: 0,
          longestSessionMs = longestAppSession[packageName] ?: 0L,
          quickSessions = quickSessions[packageName] ?: 0,
          shortSessions = shortSessions[packageName] ?: 0,
          mediumSessions = mediumSessions[packageName] ?: 0,
          deepSessions = deepSessions[packageName] ?: 0,
          gatewayOpens = gatewayOpens[packageName] ?: 0,
          morningMs = morningTotals[packageName] ?: 0L,
          bgServiceMs = bgServiceTotals[packageName] ?: 0L,
          lastUsedAt = lastUsed[packageName]?.takeIf { it > 0 },
        )
      }
      .sortedByDescending { it.durationMs }

    val hourlyKeys = (hourlyTotals.keys + hourlyOpens.keys)
    val hourly = hourlyKeys
      .mapNotNull { key ->
        val durationMs = hourlyTotals[key] ?: 0L
        val opens = hourlyOpens[key] ?: 0
        if (durationMs <= 0L && opens <= 0) {
          null
        } else {
          AggregatedHourlyMetric(
            hour = key.first,
            packageName = key.second,
            durationMs = durationMs,
            openCount = opens,
          )
        }
      }

    val transitions = transitionCounts.entries
      .filter { it.value > 0 }
      .sortedByDescending { it.value }
      .take(40)
      .map { (pair, count) ->
        AggregatedTransition(
          fromPackage = pair.first,
          toPackage = pair.second,
          count = count,
        )
      }

    return AggregatedEventsResult(
      apps = apps,
      hourly = hourly,
      transitions = transitions,
      device = AggregatedDeviceMetrics(
        screenOpenCount = screenOpenCount,
        unlockCount = unlockCount,
        appSwitchCount = appSwitchCount,
        firstActiveAt = firstActiveAt,
        lastActiveAt = lastActiveAt,
        longestSessionMs = longestSessionMs,
        longestBreakMs = longestBreakMs,
        lateNightMs = lateNightMs,
      ),
    )
  }

  fun summarize(context: Context, startMs: Long, endMs: Long, hasAccess: Boolean): Map<String, Any?> {
    if (!hasAccess || endMs <= startMs) {
      return emptySummary()
    }

    val usageStatsManager =
      context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val packageManager = context.packageManager

    val lookbackStart = (startMs - 2 * 60 * 60 * 1000L).coerceAtLeast(0L)
    val usageEvents = usageStatsManager.queryEvents(lookbackStart, endMs)
      ?: throw IllegalStateException("Android usage events are temporarily unavailable.")
    val event = UsageEvents.Event()

    val normalizedEvents = sequence {
      while (usageEvents.hasNextEvent()) {
        usageEvents.getNextEvent(event)
        val normalizedType = event.toNormalizedEventType() ?: continue
        yield(
          RawUsageEvent(
            timestamp = event.timeStamp,
            eventType = normalizedType,
            packageName = event.packageName,
            className = event.className,
          )
        )
      }
    }

    val result = aggregateEvents(normalizedEvents, startMs, endMs)
    val apps = result.apps.map { app ->
      val meta = AppMetadataResolver.resolveMetadata(context, packageManager, app.packageName)
      mapOf(
        "packageName" to app.packageName,
        "appName" to meta.appName,
        "durationMs" to app.durationMs.toDouble(),
        "openCount" to app.openCount.toDouble(),
        "longestSessionMs" to app.longestSessionMs.toDouble(),
        "quickSessions" to app.quickSessions.toDouble(),
        "shortSessions" to app.shortSessions.toDouble(),
        "mediumSessions" to app.mediumSessions.toDouble(),
        "deepSessions" to app.deepSessions.toDouble(),
        "gatewayOpens" to app.gatewayOpens.toDouble(),
        "morningMs" to app.morningMs.toDouble(),
        "bgServiceMs" to app.bgServiceMs.toDouble(),
        "lastUsedAt" to app.lastUsedAt?.toDouble(),
        "isSystemApp" to meta.isSystemApp,
        "isLaunchable" to meta.isLaunchable,
        "category" to meta.category,
        "iconUri" to meta.iconUri,
        "metadataAvailable" to meta.available,
        "source" to "usage_events"
      )
    }

    val hourly = result.hourly.map { h ->
      mapOf(
        "hour" to h.hour,
        "packageName" to h.packageName,
        "durationMs" to h.durationMs.toDouble(),
        "openCount" to h.openCount.toDouble()
      )
    }

    val transitions = result.transitions.map { t ->
      mapOf(
        "fromPackage" to t.fromPackage,
        "toPackage" to t.toPackage,
        "count" to t.count.toDouble()
      )
    }

    return mapOf(
      "apps" to apps,
      "hourly" to hourly,
      "transitions" to transitions,
      "device" to mapOf(
        "screenOpenCount" to result.device.screenOpenCount.toDouble(),
        "unlockCount" to result.device.unlockCount.toDouble(),
        "appSwitchCount" to result.device.appSwitchCount.toDouble(),
        "firstActiveAt" to result.device.firstActiveAt?.toDouble(),
        "lastActiveAt" to result.device.lastActiveAt?.toDouble(),
        "longestSessionMs" to result.device.longestSessionMs.toDouble(),
        "longestBreakMs" to result.device.longestBreakMs.toDouble(),
        "lateNightMs" to result.device.lateNightMs.toDouble()
      )
    )
  }

  private fun UsageEvents.Event.toNormalizedEventType(): NormalizedEventType? {
    return when {
      eventType == UsageEvents.Event.SCREEN_INTERACTIVE -> NormalizedEventType.SCREEN_INTERACTIVE
      eventType == UsageEvents.Event.SCREEN_NON_INTERACTIVE -> NormalizedEventType.SCREEN_NON_INTERACTIVE
      eventType == UsageEvents.Event.KEYGUARD_HIDDEN -> NormalizedEventType.KEYGUARD_HIDDEN
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
        eventType == UsageEvents.Event.FOREGROUND_SERVICE_START -> NormalizedEventType.FOREGROUND_SERVICE_START
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
        eventType == UsageEvents.Event.FOREGROUND_SERVICE_STOP -> NormalizedEventType.FOREGROUND_SERVICE_STOP
      isForegroundEvent() -> NormalizedEventType.FOREGROUND
      isBackgroundEvent() -> NormalizedEventType.BACKGROUND
      isScreenInactiveEvent() -> NormalizedEventType.SCREEN_INACTIVE
      else -> null
    }
  }

  @Suppress("DEPRECATION")
  private fun UsageEvents.Event.isForegroundEvent(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      eventType == UsageEvents.Event.ACTIVITY_RESUMED
    } else {
      eventType == UsageEvents.Event.MOVE_TO_FOREGROUND
    }
  }

  @Suppress("DEPRECATION")
  private fun UsageEvents.Event.isBackgroundEvent(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      eventType == UsageEvents.Event.ACTIVITY_PAUSED
    } else {
      eventType == UsageEvents.Event.MOVE_TO_BACKGROUND
    }
  }

  private fun UsageEvents.Event.isScreenInactiveEvent(): Boolean {
    val keyguardShown = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
      eventType == UsageEvents.Event.KEYGUARD_SHOWN
    val devicePower = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
      (eventType == UsageEvents.Event.DEVICE_SHUTDOWN ||
        eventType == UsageEvents.Event.DEVICE_STARTUP)
    return keyguardShown || devicePower
  }
}
