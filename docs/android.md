# Build and release on Android

Metron uses Expo SDK 58 and React Native. Expo generates the Gradle project from [app configuration](../app.json), the [local config plugin](../app.plugin.js), and the [Kotlin usage stats module](../modules/metron-usage-stats).

## Prerequisites

- Node.js 26 and npm. The repository's `.node-version` records the major version used by CI.
- JDK 17. Set `JAVA_HOME` to that JDK if your system has multiple Java installations.
- Android Studio or the Android SDK command-line tools. Install Platform-Tools, Android SDK Platform 37.0, Build Tools 37.0.0, NDK 27.1.12297006, and CMake 3.22.1 from SDK Manager. Set `ANDROID_HOME` and add its `platform-tools` directory to your path. [Expo Android environment setup](https://docs.expo.dev/get-started/set-up-your-environment/?platform=android&device=physical&mode=development-build)
- An Android 7.0 or newer device or emulator. On a physical device, enable USB debugging and confirm that `adb devices` lists it.

## Build a debug APK

From the repository root, install dependencies, generate the native project, and build the APK.

```sh
npm ci
npm run prebuild -- --platform android --no-install
(cd android && ./gradlew :app:assembleDebug)
```

On Windows, use `gradlew.bat :app:assembleDebug` from the generated `android` directory. The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. Install it over USB or on an emulator.

```sh
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

The GitHub CI workflow attaches a `metron-debug-apk` artifact to successful default-branch builds that change the app or its packaging, and to manual runs for seven days. Unzip the artifact to get the APK and project license files. Transfer the APK to the device and open it with a trusted file manager. Android may ask you to allow that app to install packages. The debug APK is for development and testing: it retains development permissions (`INTERNET`, `ACCESS_LOCAL_NETWORK`, `SYSTEM_ALERT_WINDOW`), `android:debuggable`, and the debug signing key, which may differ from an APK you already installed. For daily personal use, follow [Prepare a release](#prepare-a-release) to build a signed release APK.

Open the app and grant Android Usage Access. Use a few apps on the device and then run **Settings → Refresh now** to check that Metron imports data. If charts remain empty, check **Settings → Data health & refresh history** for missing dates or import errors.

## Regenerate native files

The root `android/` directory is generated and ignored by Git. Keep changes that must survive regeneration in the app configuration, the config plugin, or the local module. To reproduce a clean CI prebuild, use the following command. It replaces the generated Android project, so save any exploratory native edits before running it. [Expo native generation guide](https://docs.expo.dev/workflow/continuous-native-generation/)

```sh
npm run prebuild -- --platform android --clean --no-install
```

## Prepare a release

1. Set the app version and Android version code in [app.json](../app.json). Increase the Android version code for each release and keep the package version and lockfile in sync.
2. Run the [project checks](../CONTRIBUTING.md#working-on-a-change) and test installation, Usage Access, CSV export, and JSON backup and restore on Android.
3. Generate a clean Android project. The generated release variant is unsigned. Open it in Android Studio and use **Build → Generate Signed Bundle / APK**. Use the maintained release key for a sideload APK or the upload key for a Play app bundle. Keep keystores and credentials outside Git. [Android signing guide](https://developer.android.com/studio/publish/app-signing)
4. Verify the artifact's signing certificate, app ID, and version. Install the signed APK on a test device and verify upgrades from the previous signed release when one exists.
5. For a GitHub release, publish the signed APK with its SHA-256 checksum, version notes, and the applicable license notices. Keep CI debug artifacts for testing.

Metron uses the application ID `com.kindled.metron` so compatible installations can upgrade without losing their local history. Android requires the same application ID and signing key for an in-place upgrade. If the keys differ, export a JSON backup from the existing install before uninstalling it, then install Metron and restore the backup.
