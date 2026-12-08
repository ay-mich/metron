package expo.modules.metronusagestats

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.util.concurrent.ConcurrentHashMap

class AppMetadataResolverTest {
  @After
  fun tearDown() {
    AppMetadataResolver.clearCache()
  }

  @Test
  fun reusesMetadataWithinTtlAndInvalidatesWhenExpiredOrIconDeleted() {
    val cache = ConcurrentHashMap<String, AppMetadataResolver.CachedEntry>()
    val iconFile = File.createTempFile("metron-icon-", ".png").apply {
      writeBytes(byteArrayOf(1, 2, 3, 4))
    }
    try {
      var loads = 0
      val load: () -> Pair<AppMetadata, File?> = {
        loads += 1
        AppMetadata("App v$loads", false, true, "Social", iconFile.toURI().toString()) to iconFile
      }

      val first = AppMetadataResolver.resolveWithSharedCache("com.example", 1_000L, cache, load)
      val cached = AppMetadataResolver.resolveWithSharedCache("com.example", 10_000L, cache, load)
      assertEquals(1, loads)
      assertEquals(first, cached)

      // Deleting the cached icon file invalidates immediately even within TTL.
      iconFile.delete()
      val afterIconDeleted = AppMetadataResolver.resolveWithSharedCache("com.example", 20_000L, cache) {
        iconFile.writeBytes(byteArrayOf(5, 6))
        load()
      }
      assertEquals(2, loads)
      assertEquals("App v2", afterIconDeleted.appName)

      // Advancing past the 5-minute TTL reloads metadata cleanly.
      val afterExpiry = AppMetadataResolver.resolveWithSharedCache(
        "com.example",
        20_000L + 5 * 60_000L,
        cache,
        load,
      )
      assertEquals(3, loads)
      assertEquals("App v3", afterExpiry.appName)
    } finally {
      iconFile.delete()
    }
  }
}
