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
