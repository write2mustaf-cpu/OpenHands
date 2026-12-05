# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A searchable command menu in the chat composer, opened from the `+` button,
  that groups file, build, tool, navigation, and settings actions and supports
  keyboard navigation, `Enter` to run, and `Esc` or outside-click to dismiss.
- A `/settings` command that lists, reads, changes, resets, undoes, and reviews
  setting changes, requires `--confirm` for sensitive settings, and keeps a
  bounded history that survives reloads.

### Improved

- The composer now shows only the command menu and the send button; the model,
  LLM profile, agent profile, and Git controls live inside the menu, with
  search across all of them.

### Fixed

- Docker image tags in `README.md` and `README.windows.md` now match the
  released version, and the documented session-key path works outside the
  container entrypoint.
- Refreshed vulnerable transitive dependencies and narrow overrides
  (`dompurify`, `typed-rest-client.qs`, `brace-expansion@1`), reducing
  `npm audit` findings from 32 to 17.

## [1.47.2] - 2026-11-27

### Added

- Signed Android release APK for phones and tablets, with a branded launcher
  icon, adaptive icon, and dark splash screen.
- Android build, install, and local-server documentation in `README.android.md`.

### Improved

- Android launcher and splash artwork now use the Agent Canvas icon instead of
  the default Capacitor assets.

## [1.47.1] - 2026-11-27

### Added

- Linux x64 desktop distribution with an AppImage and a Debian/Ubuntu `.deb`
  package, including bundled Node.js and uv runtimes.

## [1.47.0] - 2026-11-27

### Added

- iPhone and iPad app project built with Capacitor, including a shared Xcode
  scheme, app icon, dark launch screen, and local-network access for an Agent
  Server.
- Unsigned IPA CI workflow for macOS runners, with the IPA published as a
  release asset for sideloading.
- iOS build, sideload, and local-server documentation in `README.ios.md`.

## [1.46.17] - 2026-11-27

### Added

- Windows x64 desktop distribution with a native NSIS installer and portable
  ZIP, including bundled Node.js and uv runtimes.
- Restore individual or all overwritten files from their recorded fusion backups.
- Surface unresolved Git conflict files in the repository fusion Git panel.

### Improved

- Suggest existing local and remote branches while creating, checking out, or
  merging a branch.
- Record the exact backup path for every overwritten file so a restore is
  deterministic and scoped to the current fusion session.

## [1.46.16] - 2026-11-27

### Added

- **Repository Fusion** workspace for cloning a base and source repository, analyzing
  features, files, symbols, imports, and dependencies, previewing changes, and applying
  selected features into the base checkout.
- Feature discovery for nested source containers such as `src/features`, `src/modules`,
  `src/services`, `src/engines`, `src/pages`, and `src/routes`.
- Per-file conflict overwrite selection with automatic backups and full rollback when a
  copy or dependency merge fails.
- Repository Git controls for status, history, remotes, branches, ahead/behind state,
  working-tree diff, checkout, fetch, pull, push, commit, branch creation, and merge.
- Markdown export of the fusion analysis, selected features, conflicts, applied files,
  backups, and verification results.
- Arabic language support with right-to-left layout, text-direction helpers, Arabic
  translations, and RTL-aware controls across the application.
- Daily usage quotas with separate limits for project creation and build operations,
  plus a dedicated Quotas settings page.
- Telegram bot integration, Telegram settings, mobile message formatting, and a mobile
  receiver bridge.
- AI tuning panel and expanded SDK settings controls.
- Support settings page and support links.
- Capacitor Android application source with a release APK versioned as `1.46.16`
  (`versionCode` `14616`).

### Improved

- Repository analysis now resolves internal imports, detects shared symbols and files,
  reports dependency version conflicts, and reuses a single Python interpreter.
- File preview and apply operations run with bounded concurrency, with deterministic
  rollback after partial failures.
- Dependency installation and build verification detect npm, pnpm, yarn, and bun.
- Settings navigation, command menu, conversation tabs, sidebar layout, workspace
  dropdowns, project creation, and chat plan controls were refined.
- Search normalization and text-direction utilities improve Arabic and mixed-language
  search and display.
- Android packaging, Capacitor configuration, and runtime path handling were added
  alongside the existing web and Windows workflows.

### Fixed

- Prevented unsafe repository paths, invalid branch names, credential leakage in command
  output, and pull operations over dirty checkouts.
- Restored the base checkout when a selected file copy fails.
- Improved hydration-safe persistence of repository fusion inputs.
- Corrected semantic status styling and several accessibility and empty-state issues.

### Tests

- Added repository fusion engine and analyzer tests, including per-file overwrite,
  rollback, Git state, and package-manager verification coverage.
- Added coverage for Arabic text direction, search normalization, quotas, Telegram
  settings, support settings, and AI tuning.

## [1.0.0-alpha.2] - 2025-05-11

### Added

- Initial npm package release of `@openhands/agent-canvas`
- CLI entry point (`npx @openhands/agent-canvas`) to run full stack locally
- Library build mode with component barrel exports
- Subpath exports for modular imports:
  - `@openhands/agent-canvas/browser`
  - `@openhands/agent-canvas/conversation`
  - `@openhands/agent-canvas/files`
  - `@openhands/agent-canvas/settings`
  - `@openhands/agent-canvas/sidebar`
  - `@openhands/agent-canvas/terminal`
  - `@openhands/agent-canvas/i18n`
- TypeScript type declarations
- GitHub Actions workflow for automated npm publishing (OIDC trusted publishing)

[Unreleased]: https://github.com/write2mustaf-cpu/OpenHands/compare/v1.47.2...HEAD
[1.47.2]: https://github.com/write2mustaf-cpu/OpenHands/releases/tag/v1.47.2
[1.47.1]: https://github.com/write2mustaf-cpu/OpenHands/releases/tag/v1.47.1
[1.47.0]: https://github.com/write2mustaf-cpu/OpenHands/releases/tag/v1.47.0
[1.46.17]: https://github.com/write2mustaf-cpu/OpenHands/releases/tag/v1.46.17
[1.46.16]: https://github.com/write2mustaf-cpu/OpenHands/releases/tag/v1.46.16
[1.0.0-alpha.2]: https://github.com/OpenHands/agent-canvas/releases/tag/v1.0.0-alpha.2
