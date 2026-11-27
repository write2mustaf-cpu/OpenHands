# Android app

Capacitor 7 shell for OpenHands Agent Canvas. It packages the same `build/`
SPA that the web and Windows apps use, with Android hardware-back handling,
safe-area layout, edge-to-edge margins on Android 15, and local-HTTP backend
support.

## Prerequisites

- JDK 21
- Android SDK platform 35 and build-tools 35.0.0
- `ANDROID_HOME` pointing at the SDK

## Build a signed release APK

```bash
npm run build:app
npx cap sync android
cd android
ANDROID_KEYSTORE_PROPERTIES=/absolute/path/keystore.properties \
  ./gradlew assembleRelease
```

`keystore.properties`:

```properties
storeFile=/absolute/path/release.jks
storePassword=...
keyAlias=...
keyPassword=...
```

Output: `android/app/build/outputs/apk/release/app-release.apk`.

Without `ANDROID_KEYSTORE_PROPERTIES` the release build is unsigned. For a
debug-signed installable APK, run `./gradlew assembleDebug` instead.

## Notes

- `minSdkVersion` 23, `targetSdkVersion` 35.
- Cleartext traffic is enabled so a local agent-server on plain HTTP can be
  reached; use HTTPS backends when the device is on an untrusted network.
- `android/local.properties`, `keystore.properties`, the keystore, and the
  copied web assets are gitignored.
