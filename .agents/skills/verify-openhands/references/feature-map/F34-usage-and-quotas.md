# F34 — Usage and quotas

Agent Canvas keeps two client-side daily budgets: 10 **project creations** and
20 **build operations**. A budget is charged only when the operation starts
successfully; browsing, previews, plan edits and follow-up messages are free,
and failed requests release their reservation. The 24-hour window starts with
the first charged operation and resets automatically. Counters live in signed
`localStorage` copies, and the sidebar plus `/settings/quotas` show the
remaining balance, history, reset time and an exportable report.

Source: `src/routes/quotas-settings.tsx`, `src/components/features/settings/quotas/`, `src/services/quota-service.ts`, `src/hooks/use-quota.ts`, `src/hooks/mutation/use-create-conversation.ts`, `src/hooks/mutation/use-new-conversation-command.ts`, `src/hooks/use-handle-build-plan-click.ts`, `src/components/features/projects/new-project-modal.tsx`, `src/components/features/sidebar/sidebar-rail-body.tsx`, `src/constants/settings-nav.tsx`.

## Sub-features

- `F34.page`: `/settings/quotas` shows the intro, a creation card (`quota-card-create`) and a build card (`quota-card-build`) with remaining/limit, used, in-progress, a progress bar, `Resets in` countdown and localized `Resets at`, the charging rules, the period hint and `Recent quota activity`.
- `F34.sidebar`: the sidebar link `sidebar-quota-status` shows `create/10` and `build/20` remaining, turns warning-coloured when creations ≤2 or builds ≤4, links to `/settings/quotas`, and is hidden when quota storage is unavailable.
- `F34.create-charge`: creating a new top-level conversation or a new project charges one creation after the server accepts it; remaining drops by one, the card and sidebar update, and history gains a `Charged · Creation` row. A child/follow-up conversation launched with a parent does not charge.
- `F34.build-charge`: pressing **Build** on a plan (`plan-preview-build-button` or the Planner tab's Build row) charges one build when a conversation is active; the remaining count drops and history gains `Charged · Build`.
- `F34.release`: if the guarded request fails, the reservation is released, history gains `Reservation released`, and a retry does not charge twice; the same operation id is idempotent.
- `F34.exhausted`: at zero creations the next create is blocked with `The daily creation limit (10) is reached. It resets automatically.`; at zero builds the Build action is disabled and a click shows `The daily build limit (20) is reached. It resets automatically.`; New project shows `new-project-quota-exhausted`.
- `F34.reset`: when the 24-hour window ends the counters return to 10/20, history gains `Daily window reset`, and the countdown starts a new window on the next charge.
- `F34.export`: `quota-export-report` downloads `openhands-quotas-<YYYY-MM-DD>.json` with `schemaVersion`, `exportedAt`, the period start/end, both buckets and the history; `quota-refresh` re-reads storage and updates the page.
- `F34.storage`: counters are stored twice (`openhands.quota.v2` and `openhands.quota.v2.backup`) with an HMAC signature; losing or corrupting one copy recovers the other, while unavailable storage (for example a blocked `localStorage`) shows `quota-storage-unavailable` and hides the sidebar status.
- `F34.rules`: the page lists the five charging rules: only successful operations charge, creations and builds never borrow from each other, browsing is free, reservations are idempotent, and counters are mirrored and signed locally.

## How to get to it (user POV)

- **Settings › Usage & Quotas**, direct URL `/settings/quotas`.
- Command menu entry for quotas.
- The sidebar remaining-counts link (`testid=sidebar-quota-status`).

## Driving it with control-openhands

Preconditions:

- Baseline local backend; the page itself needs no LLM.
- Start from a browser profile with no quota state (`browser reset`) or clear
  `openhands.quota.*` keys so the counters are 10/20.
- Charging needs a working Agent Server: one conversation creation is enough
  for `F34.create-charge`; the build branch needs a plan-mode conversation.
- A full 10-creation exhaustion is expensive. Drive it only when the run's
  budget allows, and record the actual count.

- **Page and sidebar (`F34.page`, `F34.sidebar`).** `control-openhands browser
  goto /settings/quotas`. `testid=quotas-settings-screen` is visible;
  `browser text 'testid=quota-card-create'` contains `10` and `of 10`;
  `browser text 'testid=quota-card-build'` contains `20` and `of 20`;
  `testid=quota-history` says `No quota activity yet.` On `/conversations`,
  `testid=sidebar-quota-status` shows `10/10` and `20/20`; its `aria-label`
  names the remaining creations and builds.

- **Creation charge (`F34.create-charge`).** From the home composer start one
  new conversation (`control-openhands conversation start --prompt "Say hi"`,
  no wait needed). Return to `/settings/quotas`: the creation card reads
  `9` remaining and `Used: 1`, and `testid=quota-history` has one `Charged`
  row of kind `Creation`. The sidebar link reads `9/10`. Open an existing
  conversation and send a follow-up: the counter stays at 9.

- **Build charge (`F34.build-charge`).** In a conversation that produced a
  plan, click `testid=plan-preview-build-button` (or the Planner tab's Build
  row). The build card drops by one and history gains `Charged · Build`. This
  branch needs plan mode (F05/F06) and a model; record it `blocked` when no
  model or plan is available.

- **Release (`F34.release`).** Stop the Agent Server with
  `control-openhands service stop agent-server`, then start a conversation:
  the request fails, and after restarting the service
  (`control-openhands service resume agent-server` or `restart`) the creation
  counter is unchanged and history shows `Reservation released`. Record the
  actual toast/error.

- **Exhaustion (`F34.exhausted`).** Create conversations until the creation
  card reads `0` remaining. The next create is rejected with the
  `The daily creation limit (10) is reached…` toast, no conversation is added,
  and the page shows the same warning. For builds, spend the 20-build budget
  in a plan conversation; the Build button becomes disabled and its toast names
  the limit. New project (`new-project-button`) shows
  `testid=new-project-quota-exhausted` and keeps Create disabled.

- **Reset and export (`F34.reset`, `F34.export`).** Read the period end from
  the card (`Resets at`) or `browser eval
  "JSON.parse(localStorage.getItem('openhands.quota.v2')).periodEndsAt"`.
  Move the clock past it with `control-openhands browser clock <ISO time>` and
  reload; the cards return to 10/20. Click `testid=quota-refresh` (or wait for
  the 30-second refresh loop) and history gains a `Daily window reset` row.
  Click `testid=quota-export-report` and check `browser downloads` for
  `openhands-quotas-<date>.json`; parse it and compare `create.remaining` and
  `build.remaining` with the cards. Click `testid=quota-refresh`; the values
  stay the same and the button re-enables.

- **Storage (`F34.storage`).** Read both keys with `browser eval`; each is JSON
  with a `signature`. Delete only `openhands.quota.v2`, reload, and the
  counters come back from `openhands.quota.v2.backup`. Then overwrite both keys
  with `{"version":2}` (no signature), reload: the page starts a fresh 10/20
  window rather than trusting the corrupt copies. To reach
  `testid=quota-storage-unavailable`, block storage before load (for example
  `browser eval "Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}})"`
  before navigating, or a private/embedded context); record whether the
  browser allows that injection.

## Gotchas

- Quotas are per browser profile, not per backend or account. `browser reset`
  or clearing `openhands.quota.*` resets them.
- The sidebar status is hidden until the store is ready and writable; a missing
  link can mean storage is blocked, not that the feature is absent.
- Child conversations (launched by an agent with a parent) never charge; do not
  use them to test the creation budget.
- A build reservation is released on a failed send, but a successful send that
  the model later aborts still counts as charged.
- The countdown ticks every second and the store refreshes every 30 s or when
  the tab becomes visible; use `browser clock` for reset checks instead of
  waiting a day.
