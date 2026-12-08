# Metron — Agent Engineering & Maintenance Guide

Standing instructions for AI agents working on the Metron codebase. Follow these rules on every feature, fix, and refactor.

> **Expo SDK 58 has changed.** Read the exact versioned docs at https://docs.expo.dev/versions/v58.0.0/ before writing or modifying Expo or React Native code.

## Quick Feature Checklist

Before considering any feature or change complete, verify:
- [ ] **Expo SDK 58 & native reproducibility**: Checked the v58.0.0 docs for Expo APIs; any native permission, build, or Kotlin change lives in `app.json`, `app.plugin.js`, `config/`, or `modules/metron-usage-stats/` (never only inside the gitignored `android/` folder).
- [ ] **Local-first privacy & security**: Zero telemetry or remote logging; release manifest strips forbidden permissions (`config/android-release-manifest.xml`); `allowBackup: false`; backup imports strictly validated in `src/domain/backupFormat.ts`; CSV exports formula-safe (`src/domain/csvFormat.ts`).
- [ ] **Upgrade compatibility & data preservation**: Compatibility-critical identifiers (`com.kindled.metron`, `metron.db`, `metron-daily-usage-refresh`) remain unchanged; `saveDaySnapshots` (`src/db/snapshots.ts`) never overwrites richer `android_usage_events` detail with empty or coarser `android_usage_stats` snapshots.
- [ ] **SQLite safety & performance**: Parameterized queries only; all writes serialized via `writeDatabase` / `writeTransaction` (`src/db/client.ts`); batched inserts stay under SQLite's 999-bind limit; schema additions bump `SCHEMA_VERSION` with idempotent migrations (`src/db/migrations.ts`).
- [ ] **UI & theme consistency**: Uses `useTheme()` (`src/theme/index.ts`) for light and dark modes, reuses `src/components/ui/` and `src/components/charts/`, and handles loading, empty, and error states cleanly.
- [ ] **Tests**: New analytics, storage, backup/export, or bug-fix changes include deterministic unit/regression tests under `src/__tests__/`.
- [ ] **Changelog**: Record meaningful user-facing changes under `## [Unreleased]` in [CHANGELOG.md](./CHANGELOG.md). Do **not** bump version numbers unless explicitly asked to cut a release.
- [ ] **Verification**: `npm run typecheck`, `npm test`, and `npm run lint:unused` all pass cleanly (plus Android prebuild and manifest/APK checks when touching native code or config).

---

## 1. Architecture & Single Sources of Truth

Metron is a local-first Android screen-time tracker built with **Expo SDK 58**, **Expo Router**, **SQLite (`expo-sqlite`)**, and a checked-in **Kotlin Expo native module**.

- **Continuous Native Generation (CNG)**: The root `android/` directory is generated via `npm run prebuild -- --platform android --no-install` and ignored by Git. Every native change that must survive `--clean` prebuilds belongs in:
  - `app.json` — Expo config, app identity, permissions blocklist, plugins
  - `app.plugin.js` — Gradle build customizations (bundled debug JS, unsigned release build, release manifest sourceSet)
  - `config/android-release-manifest.xml` — release-only permission removals
  - `modules/metron-usage-stats/` — Kotlin module (`MetronUsageStatsModule.kt`, `UsageEventsAggregator.kt`, `AppMetadataResolver.kt`, `BackupReader.kt`)
- **Compatibility-critical identifiers (do NOT rename)**:
  - Android application ID: `com.kindled.metron` (`app.json`) — required for in-place Android upgrades
  - SQLite database file: `metron.db` (`src/db/client.ts`) — preserves local user history across upgrades
  - Background task name: `metron-daily-usage-refresh` (`src/services/backgroundRefresh.ts`) — preserves registered WorkManager schedules
  - Native module name: `MetronUsageStats` (`modules/metron-usage-stats/`)
- **Single sources of truth** — reuse and extend existing modules rather than duplicating logic:
  - Native bridge & types: `modules/metron-usage-stats/src/MetronUsageStats.types.ts`, `MetronUsageStatsModule.ts`
  - Pure domain logic (zero React Native / Expo runtime imports):
    - `src/domain/types.ts` (domain models & `ALL_CATEGORIES`)
    - `src/domain/filters.ts` (inclusion/exclusion rules & `PACKAGE_FILTER_SQL` — keep aligned with `isLauncherOrSystemNoise` in `UsageEventsAggregator.kt`)
    - `src/domain/appNames.ts` (display-name normalization)
    - `src/domain/time.ts` (date validation, date math, and formatters)
    - `src/domain/analytics.ts` (pure aggregations & behavioral signals)
    - `src/domain/backupFormat.ts` (backup validation & date range validation)
    - `src/domain/csvFormat.ts` (CSV serialization & formula-safe `csvCell`)
  - SQLite persistence (`src/db/`): `client.ts`, `migrations.ts`, `snapshots.ts`, `queries.ts`, `preferences.ts`, `backup.ts`, `types.ts`, exported via `src/db/index.ts`
  - App services (`src/services/`):
    - `capture.ts` (serialized Android capture, rebuild, reset, restore)
    - `queries.ts` (screen view-model loaders — screens should load data through `src/services/queries.ts`, not query `src/db/` directly)
    - `backgroundRefresh.ts`, `backup.ts`, `exportCsv.ts`, `exportCache.ts`
  - Global app state & mutations: `src/context/UsageContext.tsx`
  - Theme tokens & category palette: `src/theme/index.ts`
  - Shared UI & charts: `src/components/ui/`, `src/components/charts/`, `src/components/overview/`

---

## 2. Privacy & Security

Metron is **strictly local-first and offline-only** in release builds:
- **No network or telemetry in releases**: Never add analytics SDKs, crash reporters, remote logging, or OTA updates (`updates.enabled: false` in `app.json`). Release builds must continue removing `INTERNET`, `ACCESS_LOCAL_NETWORK`, and `SYSTEM_ALERT_WINDOW` via `config/android-release-manifest.xml`, blocking `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE`, and keeping `android.allowBackup: false`.
- **Release signing & secrets**: Never commit keystores (`*.jks`, `*.keystore`), signing credentials, `.env` files, or personal usage exports (`*-backup-*.json`, `*-usage-*.csv`). Keep the generated release variant unsigned (`app.plugin.js`).
- **Backup & restore validation**:
  - Every imported backup must pass `validateBackup` in `src/domain/backupFormat.ts` (version check, strict date/package/category/limit/duration/enum validation, duplicate key rejection, 32 MiB byte cap).
  - Portable `metadata` export/import is restricted to `PORTABLE_SETTINGS` (`theme_mode`, `daily_goal_minutes`). Never export or import device-local paths (`icon_uri`), internal schema flags, or refresh logs.
  - Native backup reads (`BackupReader.readBackupText` in `BackupReader.kt`) must accept only `content://` URIs and enforce the byte limit while streaming.
- **Export & local URI hygiene**:
  - Preserve CSV formula-injection neutralization in `csvCell` (`src/domain/csvFormat.ts`).
  - Route temporary exports through `src/services/exportCache.ts` so stale exports are pruned automatically and `resetDataAndExports` clears cached copies.
  - `AppIcon` (`src/components/ui/AppIcon.tsx`) must only load cached PNGs inside `${Paths.cache.uri}/app_icons` matching the sanitized package name — never render arbitrary URIs from restored rows.

---

## 3. SQLite Storage, Migrations & Data Integrity

- **Preserve captured history**: Android ages out raw `UsageEvents` quickly. `writeDaySnapshot` (`src/db/snapshots.ts`) must never replace an existing `android_usage_events` day (or any day with granular detail) with empty data or coarser `android_usage_stats` totals.
- **Serialized writes, WAL reads**: Route all mutations through `writeDatabase` / `writeTransaction` (`src/db/client.ts`), which serialize on a dedicated WAL writer connection with `PRAGMA busy_timeout = 5000` on both reader and writer connections.
- **Parameterized queries & batching**: Never interpolate user or package values into SQL strings. Use `insertRows` to batch multi-row inserts below SQLite's 999-parameter limit on older Android builds.
- **Idempotent schema migrations**: Keep `CREATE TABLE IF NOT EXISTS` in `runMigrations()` (`src/db/migrations.ts`) aligned with `addColumnIfMissing(...)` upgrades and bump `SCHEMA_VERSION` when adding columns, tables, or indexes. Never drop user data during migrations.
- **SQL / TypeScript filter parity**: Any change to `OBVIOUS_BACKGROUND_PACKAGES` or `BACKGROUND_PACKAGE_PARTS` in `src/domain/filters.ts` automatically updates `PACKAGE_FILTER_SQL`; verify `getLatestMonthlyUsage()` still matches `aggregateMonthlyTotals()` in `src/__tests__/storage.test.ts`.

---

## 4. UI, Theme & UX Standards

- **Light & dark theme parity**: Read all colors, radii, and spacing from `useTheme()` (`src/theme/index.ts`). Do not hardcode light-only or dark-only surfaces/text colors.
- **Reuse shared components**: Prefer components in `src/components/ui/` and `src/components/charts/` over one-off layouts.
- **Resilient screen states**: Every screen must handle loading, empty/missing data, invalid route params (`[date]`, `[packageName]`), and rejected async loads without leaving an infinite spinner or unhandled promise rejection.
- **Accessibility**: Provide `accessibilityLabel` on icon-only buttons, switches, text inputs, and interactive chart bars/cells.
- **Strict TypeScript**: Keep `tsc --noEmit` error-free with `"strict": true`; avoid `any`, and keep `knip` free of unused files, exports, or dependencies.

---

## 5. Testing Standards

- **Fast local SQLite & analytics tests**: Tests run via Node's built-in test runner and `tsx` (`npm test` → `tsx --test src/__tests__/*.test.ts`). Storage tests run against real SQLite using Node's `node:sqlite` (`DatabaseSync`) — no Android emulator required for TypeScript logic.
- **Tests for every feature & bug fix**: Add unit tests for new analytics helpers, storage queries/migrations, filter rules, backup validation, and export formatting. Every bug fix should include a regression test that fails without the fix and passes with it.
- **Cover edge cases**: Empty datasets, missing days, incomplete Today vs. completed days, excluded system apps, zero denominators, invalid calendar dates (e.g., `2026-02-29`), duplicate backup keys, and failed/interrupted refreshes.
- **Deterministic & offline**: Tests must never depend on external network access, wall-clock flakiness, or test execution order.

---

## 6. Versioning & Release Hygiene

- **Keep version fields in sync when cutting a release**:
  1. `package.json` (`"version"`) and `package-lock.json`
  2. `app.json` (`expo.version` and `expo.android.versionCode`, incrementing `versionCode` on every Android release)
- **Do not bump versions** during routine features or fixes unless explicitly asked to cut a release.
- **Keep docs in sync**: Update `README.md`, `docs/android.md`, `docs/privacy.md`, `CONTRIBUTING.md`, and `CHANGELOG.md` whenever permissions, build prerequisites, backup formats, or user-visible behavior change.

---

## 7. Code Hygiene & Verification

- Keep diffs focused: avoid unrelated refactors, dead code, unused imports, or stray debug `console.log` statements.
- Run these checks from the repository root before finishing any code change:

```bash
# TypeScript typecheck, unit tests, unused code/exports, and dependency audit
npm run typecheck
npm test
npm run lint:unused
npm audit --audit-level=high
```

- When changing native Kotlin code, `app.json`, `app.plugin.js`, or `config/android-release-manifest.xml`, also verify clean Android prebuild, release manifest/signing invariants, and APK assembly:

```bash
npm run prebuild -- --platform android --clean --no-install
(cd android && ./gradlew :metron-usage-stats:testDebugUnitTest :app:processReleaseMainManifest :app:signingReport :app:assembleDebug --no-daemon)
```
