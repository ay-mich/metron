# Metron

<img src="assets/metron-icon.png" width="128" height="128" alt="Metron app icon">

Metron is an open-source Android screen-time tracker. See which apps you use, when you use them, and how your habits change over time. Metron stores your history on your phone and runs without an account or a cloud service.

- Browse daily and weekly trends by app and category, with hourly detail when Android provides it.
- Set a daily screen-time goal or per-app budgets and choose which apps count toward your totals.
- Keep the history Metron has already captured as Android ages out its own records.
- Export daily usage as CSV or move your history and preferences with a JSON backup.

## Try it on Android

Metron uses Android's Usage Access setting and requires a native build. The minimum Android version is 7.0 (API 24). The data Android makes available varies by version and device.

Clone this repository and install Node.js 26, JDK 17, and the [Android build tools](docs/android.md#prerequisites). Run these commands from the repository root.

```sh
npm ci
npm run prebuild -- --platform android --no-install
(cd android && ./gradlew :app:assembleDebug)
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Open Metron, choose **Open Usage Access Settings**, and allow access for Metron. Return to the app and tap **I've enabled access**. If you need another import, use **Settings → Refresh now**.

The debug APK includes its JavaScript bundle and can run without a Metro server. Usage tracking requires the Android native module, which Expo Go cannot load. Debug APKs retain development permissions (`INTERNET`, `ACCESS_LOCAL_NETWORK`, `SYSTEM_ALERT_WINDOW`), `android:debuggable`, and the debug signing key; for daily personal use, build a signed release APK where network permissions are stripped. See the [Android guide](docs/android.md) and [Privacy and data guide](docs/privacy.md) for setup, signing, and troubleshooting.

## Privacy

Metron reads Android's usage statistics and stores aggregates and preferences in SQLite. It has no telemetry, remote logging, or app-managed cloud sync. CSV exports and JSON backups can contain sensitive usage data. Your choices in Android's share sheet determine where those files go. [Privacy and data guide](docs/privacy.md)

## Contributing

Expo SDK 58 generates the Android project and loads the Kotlin UsageStats module. The interface uses React Native and Expo Router. The [contribution guide](CONTRIBUTING.md) covers local checks and bug reports. The [Git workflow](docs/git-workflow.md) covers forks, branches, and pull requests. Report suspected vulnerabilities through the [security policy](SECURITY.md).

## License

Original Metron work is available under the [Apache License 2.0](LICENSE). Third-party materials retain their licenses. [Third-party notices](THIRD_PARTY_NOTICES.md)
