# App upload + apps area (branch feat/conversation-command-menu)

Last commit: 068e0cd (pushed). Previous: 6356bcf, f6e2091, bee9008, 2bae94d, 7222d1f, 77a9107.

## What exists
- `src/utils/apk/zip.ts` — store/deflate ZIP reader (central dir + DecompressionStream).
- `src/utils/apk/axml.ts` — AXML reader + `summarizeManifest`.
- `src/utils/apk/analyze-app.ts` — `analyzeApp(file, onStage)`; 200 MB cap; returns
  kind, sha256, entryCount, uncompressedBytes, dexFiles, nativeAbis, hasSignature,
  hasAssets, manifest, topLevelEntries, fileNames, warnings.
- `src/utils/apk/app-storage.ts` — IndexedDB `openhands-uploaded-apps` / store `apps`,
  records `StoredApp` (blob + analysis + files + activity[]).
- `src/stores/app-upload-store.ts` — zustand: dialog open, panel id, load/save/remove/
  rename/logActivity.
- `src/components/features/apps/upload-app-dialog.tsx` — analyze → preview (Agree/Cancel)
  → duplicate (replace/copy/cancel) → saving → done / error+retry.
- `src/components/features/apps/my-apps-panel.tsx` — cards, detail, file list, activity,
  rename, copy, delete (confirm). Hosted by `MyAppsPanelHost` in root-layout.
- Menu: ⋮ is a bottom sheet (`conversation-command-menu.tsx`); commands `upload-app`
  and `my-apps` in chat-input-actions + conversation-commands registry.

## Not possible in the frontend
Editing resources, rebuild, signing, export need apktool/aapt2/jarsigner in the agent
runtime (belongs to the SDK repo, not Canvas).

## Remaining in-browser work
Restore points (only meaningful once editing exists) and an app-linked conversation.

## APK toolchain (verified 2026-12-05 in this container)
- No root (uid 10001) and `apt-get` fails (exit 100); `unzip` is absent. Install by
  download + Python `zipfile`, not apt.
- Working setup: `~/tools/jdk` (Temurin 17), `~/tools/apktool.jar` (2.9.3),
  `~/tools/android-15/*` (build-tools r35 extracted from build-tools_r35_linux.zip).
- `chmod +x ~/tools/android-15/*` is required; the extracted binaries are not executable.
- `scripts/apk-tool.sh <apk> <workdir> [keystore]` runs decode → rebuild → zipalign →
  apksigner → verify. Round-trip on community.4 produced a 9,034,199-byte signed APK.
- Keystore passwords come from APK_KS_PASS / APK_KEY_PASS; never hardcode them.
- `APK_TOOL_REUSE=<decoded dir>` builds from an already decoded tree, so an edit can
  skip a second decode. Verified: changed `res/values/strings.xml` app_name to
  "Canvas Test Edit", rebuilt, signed, and `aapt2 dump badging` reported
  `application-label:'Canvas Test Edit'` with the original package and version.

## Build bridge (verified 2026-12-05)
- `scripts/app-build-server.mjs` — local HTTP bridge. `GET /health`; `POST /build?label=&version-name=&version-code=` with the APK as the raw body returns the signed APK. 200 MB cap, 10 min timeout, temp dir removed per request.
- Verified: posted community.4, got 9,034,199 bytes back, `aapt2` showed `application-label:'Mustafa App'` and `versionCode='14801'`.
- Next: a UI action that POSTs the stored blob to this bridge and saves the result. It only works when Canvas runs on the same machine as the bridge.
