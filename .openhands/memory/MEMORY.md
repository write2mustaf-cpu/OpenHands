# Project Memory — OpenHands Agent Canvas

## Verification baseline (2026-12-05, v1.47.2)
- `npm ci`, `npm run lint`, `npm run build` pass. Full `npm test` takes ~12 min (972 files, ~11.5k tests).
- Feature map now covers all 43 routes and 33 feature dirs: F33 repository fusion, F34 usage and quotas, F35 Telegram bot, F36 support and feedback (commit d872730). Validate with `node .agents/skills/verify-openhands/scripts/control-openhands.mjs map check` and `map coverage`; `map check --fix-counts` rewrites per-family counts and the `N families, M sub-features` line.
- `__tests__/scripts/docs-version-sync.test.ts` catches stale Docker image tags in `README.md` / `README.windows.md`. It does not check `helm/agent-canvas/Chart.yaml` `appVersion`; release-please's generic extra-file updater left it at 1.46.0 at v1.47.2, so it was synced to 1.47.2 by hand.
- Release-please generic `extra-files` (READMEs, Chart.yaml) were stale at v1.47.2 in this fork; check them on every version bump.

## Security / dependencies
- For transitive security fixes use `npm audit fix --min-release-age=7`; verify each resolved version's `time[version]` in the npm registry is ≥7 days old.
- Existing narrow overrides live in `package.json` → `overrides` (dompurify, typed-rest-client.qs, brace-expansion@1, etc.).
- 2026-12-05: audit went 32 → 17 vulnerabilities. Remaining critical `cross-spawn` needs 7.1.1 (published 2026-11-28T23:09Z; 7-day rule blocks it until later that day). `tar` needs major 8.0.2.

## Docker state paths
- Container session key: `$HOME/.openhands/${CONFIG_STATE_SUBDIR:-agent-canvas}/api-key.txt`. `$STATE_DIR` exists only inside `docker/entrypoint.sh`, so `docker exec ... $STATE_DIR/...` fails.

## Composer command surface (2026-12-05)
- Chat composer actions are centralized in `src/components/features/chat/components/chat-input-actions.tsx` (`+`/menu trigger) + `conversation-command-menu.tsx` (searchable, keyboard, portal). Model/LLM-profile and agent-profile pickers are embedded as menu sections; Git bar moved into the menu footer but keeps `data-testid="chat-git-control-bar"`.
- `/settings` is parsed by `src/utils/settings-command.ts` and executed by `src/services/settings-engine/` through `useSettingsInterceptor` (registered in `interactive-chat-box.tsx`).
- `control-openhands map check` resolves every `Source:` path and cited test id in the feature map. Deleting a component file or a test id breaks it: keep the file/id or the map must be updated in a separate verify-skill PR.
- `check-translation-completeness.cjs` rejects values identical across locales; add legitimately identical keys (e.g. `SETTINGS_ENGINE$VALUE`) to `IDENTICAL_VALUE_ALLOWLIST`.

## Changelog conventions
- `CHANGELOG.md` is hand-curated (Keep a Changelog) even though release-please runs with `skip-changelog: true` and `changelog-type: github`; release-please does not write this file.
- Sections in use: `Added`, `Improved`, `Fixed`. Pending work goes under `## [Unreleased]`, with the `[Unreleased]` compare link at the bottom pointing at the latest tag.
- GitHub releases also ship a `CHANGELOG-<version>.md` asset and Arabic release notes; the version tag is chosen by release-please.
- `gh`/git use a URL-scoped read-only credential helper (`~/.gitconfig` → `credential.https://github.com.helper`). It wins over `GIT_ASKPASS`, so a push with a writable token still 403s unless both helpers are cleared: `git -c credential.https://github.com.helper= -c credential.helper= push` with `GIT_ASKPASS` returning the token.

## Release assets
- To publish a downloadable changelog without cutting a version, create a **pre-release with a non-`v` tag** (e.g. `changelog-2026-12-05`). Docker and npm workflows only trigger on `v*` tags, so no publish runs. Assets are public at `releases/download/<tag>/<file>`.
- Versioned releases are cut by release-please; never hand-push a `vX.Y.Z` tag (it triggers Docker/npm publish).

## Android APK builds
- The sandbox has no JDK/SDK by default. Fastest JDK: `sudo apt-get install -y openjdk-21-jdk-headless` (JAVA_HOME `/usr/lib/jvm/java-21-openjdk-amd64`). Android cmdline-tools (`commandlinetools-linux-*_latest.zip`) + `platform-tools` + `platforms;android-35` + `build-tools;35.0.0` under `~/android-sdk`; write `sdk.dir` to `android/local.properties` (gitignored).
- Build: `npm run build:app` → `npx cap sync android` → `(cd android && ./gradlew assembleDebug --no-daemon)`; debug APK is at `android/app/build/outputs/apk/debug/app-debug.apk` (~11 MB, signed with the Android debug key).
- `assembleRelease` picks up `android/keystore.properties` automatically (falls back to it when `ANDROID_KEYSTORE_PROPERTIES` is unset), so release builds are community-signed. Debug APKs cannot update over a release-signed install; uninstall first.
- Publish with a non-`v` pre-release tag (e.g. `android-1.47.2-debug`) so Docker/npm publish workflows do not trigger.

## Community signing key (local only)
- `android/agent-canvas-release.jks` (alias `agentcanvas`) and `android/keystore.properties` were generated for a community-signed release build; both are gitignored and were NOT uploaded.
- Cert: `CN=OpenHands Agent Canvas Community`, SHA-256 `7125c13e48a259e4e8e966385090ba59e82d7dcc35f702e8edfb733fb85eb979`. Future updates to that APK must use this key; back up both files.
- Published `android-1.47.2-community` (8.47 MiB) and `android-1.47.2-community.2` (8.48 MiB, from `224f67c`); same `versionCode 14702` so they install over each other. Release creation + asset upload via REST (`uploads.github.com/.../assets?name=`) works with the fine-grained PAT.

## Conversation command registry (⋮ menu ⇄ agent tool)
- `src/constants/conversation-commands.ts` is the single source: each id has group, permission (`read`/`write`/`destructive`), `agentInvocable`, search keywords (EN+AR), agent description and optional args schema. The menu reads group/keywords from it; `src/api/conversation-command-client-tool.ts` generates the tool schema from it. Add a command in both places only via this file + a handler in `chat-input-actions.tsx`.
- `executeConversationCommand(id, {source,args})` in `src/services/conversation-commands.ts` is the only runner: validates args, refuses gesture-only and destructive commands for `source: "agent"` (destructive user runs confirm in the menu), logs every run to `useConversationCommandLogStore` (persisted, 100 entries), and accepts an undo returned by `run()` for state-dependent inverses.
- `runConversationCommand(id)` still returns a boolean and defaults to `source: "agent"` — keep that default for agent-side call sites.
- Agent refusals are posted back with `CONVERSATION_COMMAND_RESULT_PREFIX` via `postClientToolResult`; the prefix is hidden in `should-render-event.ts`.

## Settings are agent-only (1.48)
- No settings screen: `/settings` renders the Support & links hub (`src/components/features/support/support-links-screen.tsx`) and `/settings/*` redirects to `/settings`. Do not reintroduce a settings page.
- `settings` client tool (`src/api/settings-client-tool.ts`, `src/services/settings-tool-invocation.ts`) is the only writer: list/get/set/reset/undo/history. Catalog in `src/services/settings-engine/registry.ts` (61 keys, label/description/storage/sensitive).
- Client keys live in `usePreferencesStore` (`src/stores/preferences-store.ts`); only font_scale, accent_color, density, animations are applied to the DOM (`use-apply-preferences.ts`). Other client keys are stored but not enforced yet — do not claim otherwise.
- Diagnostics ring buffer: `src/utils/diagnostics.ts` (installed in root layout), used by the report-a-problem dialog.

## Publishing Android releases
- `GITHUB_TOKEN` in this environment cannot create releases (`Resource not accessible by integration`); the fine-grained PAT used for git push can. Build: `npm run build:app` → `npx cap sync android` → `cd android && ./gradlew assembleRelease assembleDebug` (JDK 21 + `~/android-sdk`, keystore at `android/agent-canvas-release.jks` via `keystore.properties`). Verify with `apksigner verify --print-certs`; community cert SHA-256 is `7125c13e…eb979`.
