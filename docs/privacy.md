# Privacy and data

## What Metron reads

Android's Usage Access setting lets Metron read app-usage statistics and recent usage events. Where Android supplies the data, Metron uses it to calculate app durations and opens, hourly activity, app-to-app transitions, and screen activity such as wakes and unlocks. The Kotlin module summarizes usage events before passing the results to the app. It does not read the contents of apps, messages, or notifications. [Android UsageStatsManager reference](https://developer.android.com/reference/android/app/usage/UsageStatsManager)

## Where the data goes

Metron saves the summaries, app identifiers and labels, goals, preferences, and import diagnostics in app-local SQLite. There is no Metron account, server, telemetry, or remote logging. Android release builds omit network access permissions used by development tooling (`INTERNET`, `ACCESS_LOCAL_NETWORK`, `SYSTEM_ALERT_WINDOW`). Debug builds keep those development permissions and `android:debuggable` for local tooling, so build a signed release APK for daily personal use. The build opts out of Android's automatic cloud backup. Device-to-device transfer behavior can vary by Android version and manufacturer. [Android Auto Backup documentation](https://developer.android.com/identity/data/autobackup)

The first refresh imports whatever history Android still exposes. Android keeps raw usage events for a limited time. Metron keeps previously captured usage when a later refresh returns no data or only daily totals for a day with event detail. **Automatic daily capture** asks Android to schedule a background refresh. Android can delay or skip work, so open Metron and check **Data health & refresh history** if there are gaps.

## Export, restore, and delete

| Settings action | What it does |
| --- | --- |
| **Export CSV** | Exports stored daily app usage for spreadsheets. Choose **Full history** or an inclusive **Date range**, and optionally filter to **Included apps only** (default exports include excluded apps and record their inclusion status). |
| **Backup JSON** | Choose **Full history** or an inclusive **Date range**. Range exports include usage, coverage, and app preferences for the selected history, plus the theme and daily goal. Device-local icon paths, refresh logs, and app-to-app transitions are outside the backup format. |
| **Restore JSON** | Validates and merges a Metron backup of up to 32 MiB into the local database. Imported entries update matching records. Existing records with other keys are kept. |
| **Rebuild from Android** | Reads the history Android still has and commits usable replacements together. A failed rebuild leaves the saved history in place. Older days and better snapshots remain available. |
| **Reset local data** | Clears Metron's local history, usage preferences, cached app icons, and cached exports. The automatic capture setting stays in place. If Metron still has Usage Access, a later refresh can import data again from Android. |

If a full JSON backup exceeds 32 MiB, export consecutive date ranges as separate files and restore each file in turn. Each restore merges matching dates and apps into SQLite.

Exports are plain files. Metron opens Android's share sheet after writing the file to its local cache. A destination selected in that sheet can copy it to another app, account, or device. Metron automatically prunes cached export files older than 30 minutes on startup and before creating a new export, and **Reset local data** clears all cached copies immediately. Files saved to other destinations and Android's usage records are managed by those destinations and Android.

To stop future reads, revoke Metron's Usage Access in Android Settings. You can clear Metron's storage through Android Settings even after revoking the permission.
