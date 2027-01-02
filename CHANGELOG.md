# Changelog

All notable changes to Metron will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- `Budgeted` and `Customized` quick-filter chips with counts and empty states on the Apps tab, backed by `matchesAppQuickFilter` in `src/domain/filters.ts`.
- Optional inclusive date-range and included-apps-only filtering for CSV exports in Settings, `shareUsageCsv`, and `streamAllUsageRows`.
- Category breakdown chart and daily goal / trailing 14-day completed-average comparison pills on Day Detail, gracefully handling empty days, missing baseline days, and unset daily goals.
- Per-app under-budget streak and 30-day compliance rate on App Detail, computed from completed recorded days while excluding unrecorded days and incomplete Today.
- Daily budget hit-rate preview in App Detail and Settings when selecting preset or custom minute budgets, computed over recent completed recorded days while excluding missing days and incomplete Today.
- Frozen `v1.0.0` (schema v8) JSON backup compatibility fixture and restore regression tests covering full query-loader restoration, minimal backups, and non-destructive merge restores.

### Changed
- Made the Weekday vs. Weekend chart interactive with a tap-to-inspect daily average readout, `tabular-nums` alignment, and accessibility semantics, and linked History Personal Bests tiles and Active Day Span rows to Day Detail.
- Added an initial loading indicator and resilient retry/error/empty handling on the History tab, made Screen-Off Audio and Habit Flows chain rows tappable to inspect apps, and applied `tabular-nums` formatting consistently across Overview, History, and behavioral card readouts.
- Added explicit `accessibilityRole`, `accessibilityState`, and combined `accessibilityLabel` semantics across shared UI primitives (`SegmentedControl`, `PrimaryButton`, `SecondaryButton`, `SectionHeader`, `MinutesChipPicker`), `AppListRow`, `WatchlistCard`, interactive charts (`ActiveSpanTimeline`, `DailyBarChart`, `HourlyBarChart`, `MonthlyTrendChart`, `TimeOfDayHeatmap`, `CategoryBreakdownBar`), and Settings actions.
- Derived Data Health coverage status colors from `useTheme()` palette tokens and made the 30-day coverage strip interactive with an inline day readout and link to Day Detail.

### Fixed
- Updated the SVG selector dependency to use the patched `css-what` parser.
- Use the installed JDK in Android CI and Kotlin analysis to avoid intermittent Foojay plugin download failures.
- Stepped `addDays`, `dateRangeKeys`, and usage capture backfill loops by calendar days/offsets instead of mutating local-time `Date` timestamps so midnight-DST spring-forward transitions no longer drop the final day or skip Today's capture.
- Preserved completed `android_usage_events` days when `UsageEvents` returns a partial ring-buffer tail with less foreground duration, decoupled 7-day events backfill checks from `SCHEMA_VERSION` via `EVENTS_CAPTURE_VERSION`, and marked orphaned `running` `refresh_runs` entries as `failed` on the next refresh start.
- Preserved existing `app_preferences` columns (`custom_category`, `daily_limit_minutes`, `included`) when omitted from minimal or older JSON backups during merge restore, while still clearing columns set to explicit JSON `null`.
- Excluded incomplete Today from multi-day History time-block heatmap denominators and filtered invalid hours outside `0..23`, used recorded day counts in Overview insight daily averages, and omitted excluded apps from Today's App Budgets watchlist while preserving their saved limits.
- Made local data reset clear SQLite even when locked cache entries fail to delete, and disabled Settings refresh whenever another export, backup, restore, or reset is in progress.
- Added `onError` letter-avatar fallback to `AppIcon` when cached PNGs are evicted, added an initial loading spinner and single-rendered error state to the Apps tab, validated `[packageName]` route params on App Detail, surfaced inline errors for failed preference writes across Apps, App Detail, and Settings, and displayed an in-progress indicator instead of an error icon for `'running'` sync rows in Data Health.

## [1.0.0] - 2026-12-08

Build this source version using the [Android guide](docs/android.md).

### Added
- Today daily-goal progress bar in the Overview hero card and Today per-app budget progress bar + goal line on App Detail charts.
- Interactive month readout on Monthly Trend chart, tappable category filtering from By Category charts to the Apps tab, and category filter chips + budget limit badges in the Apps list.
- Prev/Next day navigation stepper in Day Detail, custom minute inputs for daily goals and per-app budgets, quick date-range presets for JSON backups, and tabular numerals across metric readouts.

### Changed
- Renamed application, Android package ID (`com.kindled.metron`), database filename (`metron.db`), native usage stats module (`modules/metron-usage-stats`), and documentation to Metron.
- Optimized SQLite performance: dropped redundant date indexes on composite primary keys (`SCHEMA_VERSION = 8`), tuned `synchronous = NORMAL` and `temp_store = MEMORY`, moved hourly/heatmap/data-health aggregations into SQL, added `PRAGMA data_version` caching on Overview and History loaders, batched backfill commits, and pruned `refresh_runs` beyond the latest 100 entries.
- Streamed CSV exports in paged WAL-snapshot chunks instead of loading full history into memory.
- Shared a TTL-validated `AppMetadataResolver` cache across Android capture calls and optimized `AppsTabScreen` filtering/rendering with `useDeferredValue` and memoized list rows.
- Collapsed Overview's Behavioral Patterns deep-dive cards under an expandable summary toggle by default to improve scanability.
- Reorganized source files into `src/domain/`, `src/db/`, `src/services/`, `src/components/ui/`, `src/components/charts/`, and `src/components/overview/`, and split the Android Kotlin module into focused components.
- Hardened backup validation for app categories, daily goal/limit bounds, duplicate metadata keys, and duration bounds.
- Pruned stale temporary export files automatically on startup and before new exports, and cleared cached app icons during local data reset.
- Clarified debug vs. release APK permission and signing differences in documentation.

### Fixed
- Synced restored `theme_mode` and `daily_goal_minutes` preferences immediately in app state after JSON restore.
- Handled missing/invalid route params, midnight date rollovers, async load errors (including when stale data is visible), and concurrent Settings actions safely.
- Aligned 7-day per-app trend calculation with completed-day daily averages and fixed Android `UsageEventsAggregator` screen-on, late-night noise, morning wake-up, and `getUsageStats` bucket fallback edge cases.
- Made SVG clip-path IDs unique per `DailyBarChart` instance and added `PRAGMA busy_timeout = 5000` on the WAL reader connection.

### Removed
- Removed unreachable notification-pull UI/analytics and unused `getDeviceUsageStatsAsync` native method.

[Unreleased]: https://github.com/ay-mich/metron/compare/ff3eb7f1807a1c87680c57a2a26194a06234b6f6...main
[1.0.0]: https://github.com/ay-mich/metron/tree/ff3eb7f1807a1c87680c57a2a26194a06234b6f6
