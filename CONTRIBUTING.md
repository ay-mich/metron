# Contributing to Metron

Bug reports, fixes, documentation improvements, and Android test results are welcome.

## Reporting bugs

Check for an existing issue first. Include the app version or commit, the Android version and device or emulator model, the steps you took, and what you expected to see. For usage data problems, say whether Usage Access is enabled and whether **Settings → Refresh now** changes the result.

Redact app names, package names, usage history, and other personal information from screenshots or logs. Use the [security policy](SECURITY.md) for vulnerabilities.

## Working on a change

Follow the [Android setup](docs/android.md) and [Git workflow](docs/git-workflow.md). Keep native behavior in the checked-in Expo module or app configuration so the next prebuild can reproduce it.

From the repository root, run the same checks used by CI.

```sh
npm ci
npm run typecheck
npm test
npm run lint:unused
npm audit --audit-level=high
```

For a change to native code, permissions, or application configuration, also build and install the APK. Exercise the relevant behavior on a device or emulator and include the results in your pull request.

Submit only material you have the right to contribute. Contributions are provided under the [project license](LICENSE) unless you explicitly indicate otherwise. Keep applicable license and attribution notices with third-party material. [Third-party notices](THIRD_PARTY_NOTICES.md)

### Android CI

Pull requests touching native code, dependencies, build inputs or unknown paths
build an ARM64 debug APK and run Kotlin CodeQL. TypeScript-only app changes
verify the Android JavaScript bundle. All PRs run tests, secret scanning and
JavaScript and Actions analysis. App builds on main and manual CI runs produce
the full multi-architecture APK. Kotlin analysis also runs on main and weekly.
