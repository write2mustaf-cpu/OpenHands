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
version code, version name, signature, and 16 KB zip alignment with
`apksigner`, `aapt`, and `zipalign`. Set
`ANDROID_CERT_SHA256` to pin the signer certificate, and add `--require-clean`
to reject a dirty worktree. It also writes the APK, `SHA256SUMS.txt`, and
`release.json` to the publish directory; `release.json` includes the APK hash,
signer fingerprint, git commit/dirty state, and tool versions. The publish
directory also gets a CycloneDX SBOM (`sbom.cdx.json`) covering production npm
dependencies, with its hash in `SHA256SUMS.txt` and `release.json`.

Output without `--publish`: `android/app/build/outputs/apk/release/app-release.apk`.
For a debug-signed installable APK, omit `--release`.

## Build a signed AAB

Google Play accepts an Android App Bundle instead of an APK:

```bash
BUNDLETOOL_JAR=/absolute/path/bundletool-all-1.18.3.jar \
  npm run release:android -- --no-bump --release --aab --publish dist/android-aab
```

`--aab` requires `--release`. The task runs `bundleRelease`, verifies the AAB
with `jarsigner` and `keytool`, then uses `bundletool` to confirm the package,
version code, and version name. It also generates a universal APK from the
bundle and verifies that APK's package, version, signature, and 16 KB zip
alignment, which catches bundling errors before upload. Download the verifier
once:

```bash
curl -fsSLo bundletool.jar \
  https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar
echo "a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29  bundletool.jar" \
  | sha256sum -c -
```

The published `release.json` uses `"artifactType": "aab"` and an `aab` field.
Output without `--publish`:
`android/app/build/outputs/bundle/release/app-release.aab`.

## CI release

`.github/workflows/android-release.yml` builds a signed APK on an `android-v*`
tag, an AAB on an `android-v*-aab` tag, or a manually selected APK/AAB. AAB
runs download the pinned bundletool verifier. The signing alias, store
password, and key password are preflighted with `keytool` before the build.
Configure these repository secrets:

| Secret                             | Value                                             |
| ---------------------------------- | ------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`          | Base64 of the release `.jks`                      |
| `ANDROID_KEYSTORE_PASSWORD`        | Keystore password                                 |
| `ANDROID_KEY_ALIAS`                | Release key alias                                 |
| `ANDROID_KEY_PASSWORD`             | Key password                                      |
| `ANDROID_CERT_SHA256`              | Expected signer certificate fingerprint           |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Optional: Play Developer API service account JSON |

A manual run with `artifact=aab` and `publish_to_play=true` uploads the AAB to
the **internal** Play track. The app must already exist in Play Console, and the
service account needs release permissions. Omit `publish_to_play` to build
without uploading.

Tag runs also create a GitHub release with the artifact, `SHA256SUMS.txt`, and
`release.json` attached. Every run attests build provenance; verify a download
with:

```bash
gh attestation verify OpenHands-Agent-Canvas-1.48.1-release.apk \
  --repo OpenHands/OpenHands
```

## Notes

- `minSdkVersion` 23, `targetSdkVersion` 35.
- Cleartext traffic is enabled so a local agent-server on plain HTTP can be
  reached; use HTTPS backends when the device is on an untrusted network.
- `android/local.properties`, `keystore.properties`, the keystore, and the
  copied web assets are gitignored.
