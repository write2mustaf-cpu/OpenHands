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
ANDROID_KEYSTORE_PROPERTIES=/absolute/path/keystore.properties \
  npm run release:android -- --no-bump --release --publish dist/android
```

`ANDROID_KEYSTORE_PROPERTIES` must be absolute. `keystore.properties`:

```properties
storeFile=/absolute/path/release.jks
storePassword=...
keyAlias=...
keyPassword=...
```

Gradle resolves a relative `storeFile` from `android/app`. The release task
fails before building when signing is missing, then verifies the APK package,
version code, version name, and signature with `apksigner` and `aapt`. Set
`ANDROID_CERT_SHA256` to pin the signer certificate, and add `--require-clean`
to reject a dirty worktree. It also writes the APK, `SHA256SUMS.txt`, and
`release.json` to the publish directory; `release.json` includes the APK hash,
signer fingerprint, git commit/dirty state, and tool versions.

Output without `--publish`: `android/app/build/outputs/apk/release/app-release.apk`.
For a debug-signed installable APK, omit `--release`.

## CI release

`.github/workflows/android-release.yml` builds a signed APK on manual dispatch or
an `android-v*` tag. Configure these repository secrets:

| Secret                      | Value                                   |
| --------------------------- | --------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | Base64 of the release `.jks`            |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password                       |
| `ANDROID_KEY_ALIAS`         | Release key alias                       |
| `ANDROID_KEY_PASSWORD`      | Key password                            |
| `ANDROID_CERT_SHA256`       | Expected signer certificate fingerprint |

Tag runs also create a GitHub release with the APK, `SHA256SUMS.txt`, and
`release.json` attached.

## Notes

- `minSdkVersion` 23, `targetSdkVersion` 35.
- Cleartext traffic is enabled so a local agent-server on plain HTTP can be
  reached; use HTTPS backends when the device is on an untrusted network.
- `android/local.properties`, `keystore.properties`, the keystore, and the
  copied web assets are gitignored.
