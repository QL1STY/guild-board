# Guild Board on Android

The Capacitor 8 shell around the phone build of the interface (`web/dist-phone`). How the phone's copy
gets here is in `docs/ARCHITECTURE.md`.

## What is needed

- Node 22.
- The Android SDK with platform 36 (Android Studio installs it), in `%LOCALAPPDATA%\Android\Sdk` or where `ANDROID_HOME` says.
- A JDK 21 to 24. Capacitor 8 compiles for Java 21, and its Gradle (8.14.3) runs on 24 at most, so neither JDK 17 nor 25 does.
  Eclipse Temurin 21's zip, unpacked into `%LOCALAPPDATA%\guildboard-dev\jdk-21`, is enough; nothing has to be installed.

The first build downloads Gradle and the Android libraries into `%USERPROFILE%\.gradle`.

## Building

```
powershell -ExecutionPolicy Bypass -File phone\build.ps1            # interface and debug APK
powershell -ExecutionPolicy Bypass -File phone\build.ps1 -Check     # debug APK of the test page in www-check
powershell -ExecutionPolicy Bypass -File phone\build.ps1 -Release   # signed release APK
```

`-Install` puts the APK just built on the one phone connected over USB (USB debugging allowed on the phone). The APKs are in
`phone\android\app\build\outputs\apk\`. The version is the one in `pyproject.toml`.

Android refuses to update an app signed by another key, so going from a debug APK to a release APK means removing the app first.

## The signing key

`build.ps1 -MakeKey`, once, writes `android-release.jks` and its password, `android-release.pass`, into
`%USERPROFILE%\.guildboard`, beside the release key. Neither is ever put in the repository. Back both up: without them an installed
app cannot be updated, only installed anew.

## The check on a real phone

Build with `-Check -Install`. On the page:

1. Keep a new value, close the app from the recent apps, open it: the same value shows. Clear, and it says nothing is kept.
2. Open the camera: Android asks for the permission, then the rear camera's picture shows.
3. Vibrate and Short tap are felt.
4. Back once is counted, back again leaves.
5. The text stands clear of the status bar and the gesture bar.

## For the interface

- The bridge's plugin is `Keep`: `get(): {value: string | null}`, `set({value})`, `clear()`.
- And `Ground`: `wear({top, bottom})`, two "#RRGGBB" colours behind the phone's bars, for a WebView older than 140 (Android 7 to 9).
- Edge to edge: `viewport-fit=cover`, and `var(--safe-area-inset-top, env(safe-area-inset-top, 0px))` and the like.
- Capacitor's logging is off (`loggingBehavior`), so that no plugin call's data reaches the phone's log.
- `android\` is written by hand on top of Capacitor's template; `cap sync` rewrites only `capacitor.settings.gradle`,
  `app\capacitor.build.gradle` and the ignored copies of the pages.
