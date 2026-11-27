# Android app

The Android app is a Capacitor wrapper around the same React bundle used by
the web, desktop, and iOS builds. The native project lives in `android/`.

## Download

Download `OpenHands-Agent-Canvas-<version>-android.apk` from the
[latest release](https://github.com/write2mustaf-cpu/OpenHands/releases/latest).

Requirements:

- Android 6.0 (API 23) or newer.
- An Agent Server reachable from the phone over Wi-Fi or the internet.

## Install

1. Copy the APK to the phone, or download it directly on the phone.
2. Open the file and allow installs from the app you used to download it
   (Files, Chrome, or your browser) when Android asks.
3. If Play Protect warns about an app from outside the Play Store, review the
   prompt and continue only if you trust the source.
4. Open **OpenHands Agent Canvas** and enter the Agent Server address in the
   settings, for example `http://192.168.1.20:8001`.

The APK is signed with the project's release key, so future updates signed
with the same key install over the existing app.

## Build from source

Requirements: JDK 21, Android SDK platform 35, and build-tools 35.0.0.

```bash
npm ci
npm run build:app
npx cap sync android
cd android
ANDROID_KEYSTORE_PROPERTIES=/absolute/path/keystore.properties \
  ./gradlew assembleRelease
```

The output is `android/app/build/outputs/apk/release/app-release.apk`.

Without a keystore the release build is unsigned. For a locally installable
debug build:

```bash
cd android
./gradlew assembleDebug
```

The debug APK is signed with the Android debug key and is not suitable for
public distribution.

## Local Agent Server

The WebView origin is `https://localhost`; cleartext HTTP and mixed content are
enabled because a local Agent Server normally listens on plain HTTP. Use HTTPS
when the server is reachable outside a trusted network.

Do not expose an Agent Server directly to the public internet without
authentication and TLS.
