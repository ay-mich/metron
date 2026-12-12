# Metron

[![CI](https://github.com/ay-mich/metron/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ay-mich/metron/actions/workflows/ci.yml) [![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue)](LICENSE)

**Metron** *(Greek μέτρον, "measure" or "proportion")* — named for measuring where your screen time goes and keeping daily app habits in balance.

Where did your screen time go today? Metron shows which Android apps took up the most time and how today compares with your recent habits. Your usage history stays on your phone, and you can get started without an account.

<p>
  <img src="docs/screenshots/overview.webp" width="250" alt="Metron overview with today's screen time, insights and budget progress">
  <img src="docs/screenshots/history.webp" width="250" alt="Metron history with daily screen time by category over two weeks">
  <img src="docs/screenshots/app-detail.webp" width="250" alt="Metron app detail with daily usage and a session-length breakdown">
</p>

*Android screenshots with synthetic usage data.*

## Explore your screen time

- **Check today’s usage.** See how much of your daily goal you’ve used. Open an app’s detail view to compare its usage with the budget you set for it.
- **Spot a change in routine.** Browse your history by app or category, then look at hourly activity when Android provides it. Metron keeps the history it has collected as older Android records expire.
- **Work with your own data.** Export daily totals as CSV for a spreadsheet, or use a JSON backup to move your history and preferences to another phone.

## Try it on Android

Metron uses Android's Usage Access setting and requires a native build. The minimum Android version is 7.0 (API 24). The data Android makes available varies by version and device.

For a quick test, the [CI workflow](https://github.com/ay-mich/metron/actions/workflows/ci.yml) provides a `metron-debug-apk` artifact on successful app-changing `main` builds and manual runs for seven days. See the [Android guide](docs/android.md#build-a-debug-apk) for installation.

To build from source, install Node.js 26, JDK 17, and the [Android build tools](docs/android.md#prerequisites), then run:

```sh
git clone https://github.com/ay-mich/metron.git
cd metron
npm ci
npm run prebuild -- --platform android --no-install
(cd android && ./gradlew :app:assembleDebug)
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Open Metron, choose **Open Usage Access Settings**, and allow access for Metron. Return to the app and tap **I've enabled access**. If you need another import, use **Settings → Refresh now**.

The debug APK includes its JavaScript bundle and can run without a Metro server. Expo Go lacks the native module needed for Usage Access. Debug builds retain development permissions and allow debugging. For daily use, [build a signed release APK](docs/android.md#prepare-a-release), which omits the development network permissions.

## Privacy

Metron reads Android's usage statistics and stores aggregates and preferences in SQLite. It has no telemetry, remote logging, or app-managed cloud sync. CSV exports and JSON backups can contain sensitive usage data. Your choices in Android's share sheet determine where those files go. [Privacy and data guide](docs/privacy.md)

## How it works

A [Kotlin Expo module](modules/metron-usage-stats) summarizes Android usage events and falls back to daily totals when detailed events are unavailable. The app stores the summaries in [SQLite](src/db) and preserves detailed history after Android ages out the underlying events. [TypeScript services](src/services) load the data for the [React Native and Expo Router screens](src/app).

## Contributing

See the [contribution guide](CONTRIBUTING.md) for local checks, the [changelog](CHANGELOG.md) for version history, and the [security policy](SECURITY.md) for private vulnerability reports.

## License

Original Metron work is available under the [Apache License 2.0](LICENSE). Third-party materials retain their licenses. [Third-party notices](THIRD_PARTY_NOTICES.md)
