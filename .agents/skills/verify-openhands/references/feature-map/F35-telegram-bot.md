# F35 — Telegram bot

The local stack runs a Telegram sidecar next to the Agent Server. `/settings/telegram`
configures the bot token, connects or disconnects it, controls who may use it,
sets task runtime limits, shows running and finished tasks with cancel/retry,
creates pairing codes, lists recent activity and links the support channels.
The sidecar is local-only; on a Cloud backend the page is an explanatory card,
and on native Android it becomes the on-device receiver.

Source: `src/routes/telegram-settings.tsx`, `src/components/features/settings/telegram-bot/`, `src/api/telegram-service/`, `src/hooks/query/use-telegram-bot.ts`, `src/services/telegram-mobile-receiver.ts`, `scripts/telegram/`, `scripts/dev-with-automation.mjs`, `src/constants/support.ts`, `src/constants/settings-nav.tsx`.

## Sub-features

- `F35.gate`: on a non-local backend the page shows `telegram-settings-unavailable` with `Telegram bot needs a local backend` and the switch-to-Local hint; on native Android it renders the mobile receiver instead; a local browser backend renders `telegram-settings-screen`.
- `F35.state`: while loading, `telegram-settings-loading` shows skeleton cards; a failed `/api/telegram/state` request shows `telegram-settings-error` with `Could not load the Telegram bot state.` and a **Try again** button.
- `F35.token`: the connection card (`telegram-connection-card`) accepts a token in `telegram-token-input`; an empty save reports `Enter a bot token first.`, a malformed token reports `That does not look like a Telegram bot token.`, a valid token saves and connects with `Token saved and bot connected. @<bot>`, and **Test connection** reports `Telegram accepted the token. @<bot>`.
- `F35.remove`: **Remove token** asks for a second click within a few seconds, then clears the token and reports `Token removed.`
- `F35.connection`: with a saved token, **Connect** and **Disconnect** call the sidecar and report `Bot connected.`/`Bot disconnected.`; the card's status dot and text read `Connected`, `Connecting`, `Disconnected`, `Connection error` or `Not configured`.
- `F35.access`: the access card (`telegram-access-card`) parses admin and allowed user IDs from comma, space or semicolon separated text (`telegram-admin-ids`, `telegram-allowed-ids`), exposes an open-access switch (`telegram-open-access`), and **Save access** persists the lists and reports `Settings saved.` Invalid or non-positive IDs are ignored.
- `F35.runtime`: the runtime card (`telegram-runtime-card`) sets the default workspace (`telegram-workspace`), max concurrent tasks (`telegram-max-concurrent`), task timeout in minutes (`telegram-task-timeout`), auto-start (`telegram-auto-start`) and the bot language; **Save runtime** persists them and reports `Settings saved.`
- `F35.pairing`: the access card can generate a single-use pairing code for a user or admin role; the code and its expiry appear in the card, **Copy code** copies it, and the hint tells the user to send `/pair CODE` from Telegram.
- `F35.tasks`: the tasks card (`telegram-tasks-card`) lists tasks with user, prompt, status, queue position and conversation link; **Refresh** re-reads them, **Cancel** cancels a running task, **Retry** retries a failed one, and an empty list reads `No Telegram tasks yet. Send /new from the bot to start one.`
- `F35.activity`: the `Live activity` card (`telegram-activity-card`) shows recent bot events with credentials redacted, or `No activity yet.`; the connection card shows `Uptime` and any `Last error`.
- `F35.support`: the support card (`telegram-support-card`) links the same email, Sham Cash, channel, group and Facebook destinations as `/settings/support`.

## How to get to it (user POV)

- **Settings › Telegram Bot**, direct URL `/settings/telegram`.
- Requires a **Local** backend (Settings › Runtime); Cloud shows the local-only
  card, and the Android app shows the mobile receiver.

## Driving it with control-openhands

Preconditions:

- Baseline local backend; the stack starts the Telegram sidecar on the port in
  `config/defaults.json` (`ports.telegram`, 18002) and proxies it at
  `/api/telegram`.
- No token is needed for the gate, loading, empty, validation, access, runtime,
  pairing, tasks-empty, activity and support branches.
- A real bot token from @BotFather plus Telegram network access is required for
  a successful connect/test and for a task that comes from a real chat. Without
  it those rows are `blocked`, never a pass.
- The Android receiver needs a device or emulator; a desktop browser cannot
  drive it.

- **Gate and load (`F35.gate`, `F35.state`).** `control-openhands browser goto
  /settings/telegram`. On a local backend `testid=telegram-settings-screen`
  appears; `testid=telegram-connection-card` shows the `@` handle or
  `Not configured`. Switch to a Cloud backend (F25) and reload: the page shows
  `testid=telegram-settings-unavailable` and the `Telegram bot needs a local
  backend` text, with no token field. Return to the local backend. To see the
  error card, stop the sidecar or make `/api/telegram/state` fail, reload, and
  read `testid=telegram-settings-error`; restart the stack afterwards.

- **Token validation (`F35.token`).** Leave `testid=telegram-token-input`
  empty and click **Save & connect**: the card reports `Enter a bot token
  first.` Type `123:abc` and save: the card reports `That does not look like a
  Telegram bot token.` and no request succeeds. Type a syntactically valid but
  fake token (for example `123456789:AAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`) and
  click **Test connection**: with Telegram reachable the card reports an
  invalid-token error; without network it reports the unreachable/timeout
  message. Record which one the run produced.

- **Connect and remove (`F35.token`, `F35.remove`, `F35.connection`).** With a
  real token, **Save & connect** reports `Token saved and bot connected. @<bot>`,
  the status dot turns connected and **Disconnect** reports
  `Bot disconnected.`; **Connect** reconnects. **Remove token** needs two
  clicks; after the second the card reads `Not configured` and the toast says
  `Token removed.` Restore the run's previous token state or leave it removed
  and record it.

- **Access (`F35.access`).** Fill `testid=telegram-admin-ids` with
  `111, 222;333` and `testid=telegram-allowed-ids` with `444 555`, click
  **Save access**, and the toast reads `Settings saved.` Reload: the fields
  still show the parsed lists (invalid entries such as `0`, `-1` and `abc` are
  dropped). Toggle `testid=telegram-open-access` by clicking its ancestor label
  and save; reload and read `.checked` to confirm it persisted. Clear both
  fields and save to restore open access off.

- **Runtime (`F35.runtime`).** Set `testid=telegram-workspace` to a fixture
  path, `telegram-max-concurrent` to `3`, `telegram-task-timeout` to `45`,
  toggle `telegram-auto-start`, choose a language, and click **Save runtime**.
  The toast reads `Settings saved.`; reload and confirm each value. Restore the
  original values afterwards.

- **Pairing (`F35.pairing`).** In the access card choose `Admin` in the role
  select and click **Generate code**: a code with an `Expires` time appears,
  **Copy code** writes it to the clipboard (`browser clipboard`), and the hint
  mentions `/pair CODE`. Generate a second code and confirm the first is
  single-use only after a real `/pair` from Telegram (blocked without a bot).

- **Tasks and activity (`F35.tasks`, `F35.activity`).** Without a bot the tasks
  card reads `No Telegram tasks yet. Send /new from the bot to start one.` and
  **Refresh** re-reads it. With a real bot, send `/new` and a task from
  Telegram; the card lists it with `Queued`/`Running`/`Completed`, **Cancel**
  stops a running task and **Retry** re-queues a failed one, and **Open
  conversation** opens its Agent Canvas conversation. The `Live activity`
  card lists the sidecar log lines for the same period (`No activity yet.`
  before any event), and the connection card shows `Uptime`.

- **Support (`F35.support`).** Read `testid=telegram-support-card`: the email,
  Sham Cash ID, Telegram channel, support group and Facebook links match
  `/settings/support` and open the expected destinations.

## Gotchas

- The Telegram page is local-only by design. A Cloud backend is not a failure;
  it is the `telegram-settings-unavailable` branch.
- Token validation is local (the sidecar checks the `bot_id:secret` shape);
  only **Test connection** and **Save & connect** contact Telegram.
- The sidecar persists its token in the run's state directory. Removing it
  changes later runs; restore the previous state or record the removal.
- `telegram-open-access` is a hidden checkbox inside a label; click the label,
  then read `.checked` after the toggle animation.
- Tasks only exist after a real Telegram update. A fresh sidecar has an empty
  task list, which is the expected baseline, not a broken page.
- The Android receiver is a different screen (`Start receiver`/`Stop receiver`)
  and needs a native build; do not report it from a desktop browser.
