package expo.modules.metronusagestats

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class UsageEventsAggregatorTest {
  private val utc = TimeZone.getTimeZone("UTC")

  private fun utcMs(year: Int, monthZeroBased: Int, day: Int, hour: Int, minute: Int): Long {
    val cal = Calendar.getInstance(utc)
    cal.set(year, monthZeroBased, day, hour, minute, 0)
    cal.set(Calendar.MILLISECOND, 0)
    return cal.timeInMillis
  }

  @Test
  fun foregroundEventMarksScreenOnSoForegroundServicesAreNotCountedAsAudio() {
    val startMs = utcMs(2026, Calendar.NOVEMBER, 24, 0, 0)
    val endMs = utcMs(2026, Calendar.NOVEMBER, 25, 0, 0)
    val t900 = utcMs(2026, Calendar.NOVEMBER, 24, 9, 0)
    val t905 = utcMs(2026, Calendar.NOVEMBER, 24, 9, 5)
    val t925 = utcMs(2026, Calendar.NOVEMBER, 24, 9, 25)
    val t930 = utcMs(2026, Calendar.NOVEMBER, 24, 9, 30)
    val t945 = utcMs(2026, Calendar.NOVEMBER, 24, 9, 45)

    val events = sequenceOf(
      // Screen was already on prior to lookbackStart; FOREGROUND must set isScreenOn = true
      RawUsageEvent(t900, NormalizedEventType.FOREGROUND, "com.spotify.music"),
      RawUsageEvent(t905, NormalizedEventType.FOREGROUND_SERVICE_START, "com.spotify.music"),
      // Screen-on part (9:05 -> 9:25) should NOT count as screen-off bgServiceMs
      RawUsageEvent(t925, NormalizedEventType.SCREEN_NON_INTERACTIVE, null),
      RawUsageEvent(t930, NormalizedEventType.FOREGROUND_SERVICE_STOP, "com.spotify.music"),
      // Later screen-off background playback (9:30 -> 9:45) DOES count (15m)
      RawUsageEvent(t930, NormalizedEventType.FOREGROUND_SERVICE_START, "com.spotify.music"),
      RawUsageEvent(t945, NormalizedEventType.FOREGROUND_SERVICE_STOP, "com.spotify.music"),
    )

    val result = UsageEventsAggregator.aggregateEvents(events, startMs, endMs, endMs + 120_000L, utc)
    val spotify = result.apps.first { it.packageName == "com.spotify.music" }
    assertEquals(25 * 60_000L, spotify.durationMs)
    assertEquals(20 * 60_000L, spotify.bgServiceMs)
  }

  @Test
  fun excludesSystemNoiseFromLateNightMs() {
    val startMs = utcMs(2026, Calendar.NOVEMBER, 24, 0, 0)
    val endMs = utcMs(2026, Calendar.NOVEMBER, 25, 0, 0)

    val events = sequenceOf(
      RawUsageEvent(utcMs(2026, Calendar.NOVEMBER, 24, 23, 0), NormalizedEventType.SCREEN_INTERACTIVE, null),
      RawUsageEvent(utcMs(2026, Calendar.NOVEMBER, 24, 23, 0), NormalizedEventType.FOREGROUND, "com.google.android.apps.nexuslauncher"),
      RawUsageEvent(utcMs(2026, Calendar.NOVEMBER, 24, 23, 20), NormalizedEventType.BACKGROUND, "com.google.android.apps.nexuslauncher"),
      RawUsageEvent(utcMs(2026, Calendar.NOVEMBER, 24, 23, 20), NormalizedEventType.FOREGROUND, "com.whatsapp"),
      RawUsageEvent(utcMs(2026, Calendar.NOVEMBER, 24, 23, 30), NormalizedEventType.BACKGROUND, "com.whatsapp"),
    )

    val result = UsageEventsAggregator.aggregateEvents(events, startMs, endMs, endMs + 120_000L, utc)
    assertEquals(10 * 60_000L, result.device.lateNightMs)
  }

  @Test
  fun postMidnightScrollingDoesNotHijackMorningRoutineOrFirstActiveAt() {
    val startMs = utcMs(2026, Calendar.NOVEMBER, 24, 0, 0)
    val endMs = utcMs(2026, Calendar.NOVEMBER, 25, 0, 0)
    val t0010 = utcMs(2026, Calendar.NOVEMBER, 24, 0, 10)
    val t0025 = utcMs(2026, Calendar.NOVEMBER, 24, 0, 25)
    val t0710 = utcMs(2026, Calendar.NOVEMBER, 24, 7, 10)
    val t0725 = utcMs(2026, Calendar.NOVEMBER, 24, 7, 25)

    val events = sequenceOf(
      RawUsageEvent(t0010, NormalizedEventType.FOREGROUND, "com.instagram.android"),
      RawUsageEvent(t0025, NormalizedEventType.SCREEN_NON_INTERACTIVE, null),
      RawUsageEvent(t0710, NormalizedEventType.KEYGUARD_HIDDEN, null),
      RawUsageEvent(t0710, NormalizedEventType.FOREGROUND, "com.whatsapp"),
      RawUsageEvent(t0725, NormalizedEventType.BACKGROUND, "com.whatsapp"),
    )

    val result = UsageEventsAggregator.aggregateEvents(events, startMs, endMs, endMs + 120_000L, utc)
    assertEquals(t0710, result.device.firstActiveAt)

    val whatsapp = result.apps.first { it.packageName == "com.whatsapp" }
    val instagram = result.apps.first { it.packageName == "com.instagram.android" }
    assertEquals(15 * 60_000L, whatsapp.morningMs)
    assertEquals(0L, instagram.morningMs)

    // If there is only post-midnight activity, it falls back cleanly to firstAnyActiveAt
    val lateOnly = UsageEventsAggregator.aggregateEvents(
      sequenceOf(
        RawUsageEvent(t0010, NormalizedEventType.FOREGROUND, "com.instagram.android"),
        RawUsageEvent(t0025, NormalizedEventType.SCREEN_NON_INTERACTIVE, null),
      ),
      startMs,
      endMs,
      endMs + 120_000L,
      utc,
    )
    assertEquals(t0010, lateOnly.device.firstActiveAt)
    assertEquals(15 * 60_000L, lateOnly.apps.first().morningMs)
  }

  @Test
  fun tracksSessionBucketsGatewayOpensAndTransitions() {
    val startMs = utcMs(2026, Calendar.NOVEMBER, 24, 0, 0)
    val endMs = utcMs(2026, Calendar.NOVEMBER, 25, 0, 0)
    val t1000 = utcMs(2026, Calendar.NOVEMBER, 24, 10, 0)
    val t1000_30 = t1000 + 30_000L // 30s quick session
    val t1000_40 = t1000 + 40_000L // within 20s switch
    val t1003_40 = t1000_40 + 3 * 60_000L // 3m short session

    val events = sequenceOf(
      RawUsageEvent(t1000, NormalizedEventType.KEYGUARD_HIDDEN, null),
      RawUsageEvent(t1000, NormalizedEventType.FOREGROUND, "com.whatsapp"),
      RawUsageEvent(t1000_30, NormalizedEventType.BACKGROUND, "com.whatsapp"),
      RawUsageEvent(t1000_40, NormalizedEventType.FOREGROUND, "com.youtube"),
      RawUsageEvent(t1003_40, NormalizedEventType.BACKGROUND, "com.youtube"),
    )

    val result = UsageEventsAggregator.aggregateEvents(events, startMs, endMs, endMs + 120_000L, utc)
    val whatsapp = result.apps.first { it.packageName == "com.whatsapp" }
    val youtube = result.apps.first { it.packageName == "com.youtube" }
    assertEquals(1, whatsapp.quickSessions)
    assertEquals(1, whatsapp.gatewayOpens)
    assertEquals(1, youtube.shortSessions)
    assertEquals(0, youtube.gatewayOpens)
    assertEquals(1, result.device.appSwitchCount)
    assertEquals(AggregatedTransition("com.whatsapp", "com.youtube", 1), result.transitions.single())
  }

  @Test
  fun selectDailyBucketsFiltersOutAdjacentNonOverlappingBuckets() {
    val startMs = utcMs(2026, Calendar.NOVEMBER, 24, 0, 0)
    val endMs = utcMs(2026, Calendar.NOVEMBER, 25, 0, 0)

    val prevDayBucket = UsageStatsBucket(
      packageName = "com.prev",
      firstTimeStamp = startMs - 24 * 3_600_000L,
      lastTimeStamp = startMs - 1_000L,
      lastTimeUsed = startMs - 5_000L,
      totalTimeInForeground = 600_000L,
    )
    val overlappingBucket = UsageStatsBucket(
      packageName = "com.overlap",
      firstTimeStamp = startMs - 4 * 3_600_000L,
      lastTimeStamp = startMs + 4 * 3_600_000L,
      lastTimeUsed = startMs + 2 * 3_600_000L,
      totalTimeInForeground = 300_000L,
    )

    val (fallbackChosen, isPrimary) = selectDailyBuckets(listOf(prevDayBucket, overlappingBucket), startMs, endMs)
    assertTrue(!isPrimary)
    assertEquals(listOf(overlappingBucket), fallbackChosen)

    val primaryBucket = UsageStatsBucket(
      packageName = "com.primary",
      firstTimeStamp = startMs + 60_000L,
      lastTimeStamp = startMs + 3_600_000L,
      lastTimeUsed = startMs + 120_000L,
      totalTimeInForeground = 120_000L,
    )
    val (primaryChosen, primaryFlag) = selectDailyBuckets(listOf(prevDayBucket, primaryBucket), startMs, endMs)
    assertTrue(primaryFlag)
    assertEquals(listOf(primaryBucket), primaryChosen)
    assertNull(fallbackChosen.find { it.packageName == "com.prev" })
  }
}
