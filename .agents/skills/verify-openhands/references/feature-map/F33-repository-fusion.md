# F33 — Repository fusion

Repository fusion clones two repositories into the agent workspace, compares
their files, symbols, imports and npm dependencies with a bundled Python
analyzer, and lets the user copy selected feature groups into the base
repository. It previews the resulting diff, applies files with optional
overwrite and dependency merging, keeps a backup of every replaced file, can
install and build the merged project, and exposes basic Git operations on the
base checkout. It is reachable from the Projects page but does not depend on
the `projects` experimental flag.

Source: `src/routes/repository-fusion.tsx`, `src/components/features/repositories/`, `src/services/repository-fusion/`, `src/routes/projects.tsx`, `src/constants/settings-nav.tsx`, `config/defaults.json`.

## Sub-features

- `F33.entry`: `/projects` always shows a **Repository fusion** link (`repository-fusion-link`) beside the projects header, even when Projects is off; it opens `/projects/fusion`, which renders `repository-fusion-page` with the base/source URL fields, branch fields, workspace path and the security note.
- `F33.validation`: **Clone and analyze** stays disabled until both URL fields are non-empty. An invalid URL fails before any clone with `Base repository: …` or `Source repository: …` in `fusion-error`; an invalid branch reports `Base branch: …`/`Source branch: …`; identical URL and branch report `Choose two different repositories or branches.`
- `F33.analyze`: with two valid repositories the progress rail (`fusion-progress`) advances through cloning the base, cloning the source and analyzing; then the page shows base/source comparison cards, the checkout paths, any conflicts, and `Transferable features (N)` with every feature selected.
- `F33.select`: feature rows can be searched (`Search features, files, or symbols`), filtered to conflicts only, selected individually, or with **Select all** / **Clear**; the search-empty state says `No features match the current search or filter.`
- `F33.preview`: **Preview changes** with no selection reports `Select at least one feature.`; with a selection it shows `Changes preview`, the file count and a unified diff, and offers overwrite, dependency-merge and overwrite-version options.
- `F33.apply`: **Apply selected features** writes the chosen files into the base checkout and reports `Applied files`, `Skipped files`, `Backups`, `Dependencies added`, install/build status and `diffStat` in `fusion-result`; conflicting files are skipped unless overwrite is enabled.
- `F33.backups`: each overwritten file gets a backup; **Restore** asks first and restores one file, **Restore all backups** restores every replaced file; after either the `Git output` block says `Backups restored: …`.
- `F33.verify`: enabling `Install and run the build after applying` runs the project's install and build commands after apply and records each exit code and output (`Not run` when disabled).
- `F33.git`: the base checkout section shows repository state, remotes, branches, ahead/behind, commit history and the `Working tree diff`, and supports Refresh, Fetch, Pull, Push, Commit changes with a message, Create branch, Merge branch, Checkout branch, and **Discard applied changes** with the confirmation `Discard all changes in the base checkout and restore the last commit?`.
- `F33.export`: **Export** downloads `repository-fusion-<session>.md`, a Markdown report of URLs, branches, commits, selected features, conflicts and (after apply) applied/skipped/backup files and verification results.
- `F33.persistence`: base/source URLs and branches are saved in `localStorage` and restored after a reload; **Reset** clears the analysis, preview, result and progress but keeps the typed URLs.
- `F33.cloud-gate`: on a Cloud backend without a conversation context the page shows `Open a conversation first so fusion can use its sandbox on this cloud backend.` and **Clone and analyze** stays disabled.

## How to get to it (user POV)

- `/projects` → **Repository fusion** (`testid=repository-fusion-link`) → `/projects/fusion`.
- Direct URL `/projects/fusion`.
- A local backend is the intended path; Cloud needs an open conversation so the
  page has a sandbox to clone into.

## Driving it with control-openhands

Preconditions:

- `control-openhands doctor` is `ok` and the run is on a **local** backend.
- The Agent Server workspace has `git` and `python3` (the analyzer script runs
  with `python3`, falling back to `python`).
- Network access for remote clones, or two local fixture repositories that the
  Agent Server can read. Create them with
  `control-openhands fixture git-repo --name qa-fusion-base` and
  `control-openhands fixture git-repo --name qa-fusion-source`; the command
  prints each repository's absolute path. Use `file://<path>` as the URL.
  If the Agent Server cannot see the run workspace, use two small public
  repositories instead and record the network dependency.
- No LLM is needed; the analyzer is a script, not a model call.

- **Entry (`F33.entry`).** `control-openhands browser goto /projects` and click
  `testid=repository-fusion-link` with `--expect-url '/projects/fusion'`.
  `testid=repository-fusion-page` is visible, the base URL field is
  `#fusion-base-url`, the source URL field is `#fusion-source-url`, and the
  security note mentions that credentials are never written to the report.

- **Validation (`F33.validation`).** On `/projects/fusion`,
  `testid=fusion-analyze` is disabled while either URL is empty. Fill the base
  URL with `not a url`, the source URL with a valid value, click Analyze, and
  `testid=fusion-error` reads `Base repository: Enter a valid Git URL …`.
  Fill both fields with the same URL and same branch, click Analyze, and the
  error reads `Choose two different repositories or branches.` Fill a branch
  with `bad..name` and the error names the branch.

- **Analyze (`F33.analyze`).** Fill the two fixture `file://` URLs (or public
  repositories), leave both branches empty, and click `testid=fusion-analyze`.
  `testid=fusion-progress` lists the clone/analyze stages and the button returns
  to `Clone and analyze`. The page then shows the two comparison cards, the
  base/source checkout paths and a `Transferable features (N)` heading; with two
  identical fixture repos N is at least 1.

- **Selection and preview (`F33.select`, `F33.preview`).** Click **Clear**, then
  `testid=fusion-preview`; `testid=fusion-error` reads
  `Select at least one feature.` Select a feature row, click
  `testid=fusion-preview`, and a `Changes preview` section shows the file count
  and a diff. Type a term that matches nothing in the search box and the list
  says `No features match the current search or filter.`

- **Apply, backups and restore (`F33.apply`, `F33.backups`).** With the two
  identical fixture repos, enable `Overwrite conflicting files (a backup is
  created)`, preview, then click `testid=fusion-apply`.
  `testid=fusion-result` reports `Applied files`, `Skipped files`,
  `Backups`, `Dependencies added` and a `diffStat`; the backup list appears
  under the result. Click **Restore all backups** and accept the browser
  confirm `Restore all overwritten files from their backups? …`
  (`browser dialogs`); the `Git output` block reports `Backups restored: …`.
  For a source file that does not exist in the base, apply without overwrite
  and check it is counted under `Applied files` rather than `Skipped files`.

- **Verification (`F33.verify`).** Before applying, enable
  `Install and run the build after applying`. After apply, the result shows
  install and build exit codes and their output, or `Not run` when the option
  was off. A fixture repo has no build script, so expect a non-zero or missing
  build command; record the actual values instead of assuming success.

- **Git operations (`F33.git`).** After an analysis, the base checkout section
  shows `Repository state`. **Refresh** re-reads it; **Fetch**, **Pull** and
  **Push** run on the base checkout; a commit message plus **Commit changes**
  creates a commit; a branch name plus **Create branch** creates and checks it
  out; **Merge branch** merges it back; the `Working tree diff` block reads
  `No working tree changes.` on a clean checkout. **Discard applied changes**
  asks `Discard all changes in the base checkout and restore the last commit?`
  (`browser dialogs`) and then writes
  `The base checkout was restored to the last commit.` to `Git output`.

- **Export (`F33.export`).** Click `testid=fusion-export`; `browser downloads`
  lists `repository-fusion-<session>.md`, and the toast reads
  `Repository fusion report downloaded.`

- **Persistence and reset (`F33.persistence`).** After a reload the URL fields
  still hold the values typed before. Click `testid=fusion-reset`: the analysis,
  preview, result and progress disappear, the URL fields remain, and
  `testid=fusion-analyze` is enabled again.

## Gotchas

- The analyzer writes under `.openhands/fusion/<session>/` inside the Agent
  Server workspace and clones with `--depth 1`; it needs `git` and `python3`
  there, not in the browser host.
- `file://` fixture URLs only work when the Agent Server process can read the
  run workspace. A containerized or remote Agent Server needs public
  repositories or a path it mounts.
- The page stores URLs in `localStorage`; a browser reset removes them, so
  fill them again before re-running.
- Applying is destructive to the base checkout. Always use a disposable
  fixture repository, and prefer the backup/restore branch to prove recovery.
- `testid=fusion-result` only exists after an apply; the preview and analysis
  sections have no test ids, so select them by their headings.
