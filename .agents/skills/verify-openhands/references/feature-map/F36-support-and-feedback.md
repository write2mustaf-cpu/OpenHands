# F36 — Support and feedback

`/settings/support` is the project's support and donation page: an email
address, an optional Sham Cash transfer ID, the community channels, and the
optional-donation notice, each with a copy button or an external link. A
separate **Feedback** button on the home screen opens a modal that sends a
private message and an optional email to PostHog, independently of analytics
consent and without creating a person profile.

Source: `src/routes/support-settings.tsx`, `src/components/features/feedback/`, `src/services/telemetry.ts`, `src/constants/support.ts`, `src/routes/home.tsx`, `src/constants/settings-nav.tsx`.

## Sub-features

- `F36.support`: `/settings/support` renders `support-settings-screen` with the intro (`support-intro`), the email card, the Sham Cash card, the community-channels card, and the thanks/optional note (`support-thanks`, `support-optional-note`); the nav entry is **Support & Donation**.
- `F36.copy`: `support-copy-email` copies the support email and `support-copy-sham-cash` copies the transfer ID; each button shows `Copied` for two seconds, writes the value to the clipboard, and raises the `Copied` success toast. A denied clipboard shows `Could not copy. Please select and copy manually.` instead.
- `F36.links`: **Send email** is a `mailto:` link to the support address; the Telegram channel, support group and Facebook cards open the URLs from `src/constants/support.ts` in a new tab.
- `F36.feedback-open`: on `/conversations` at desktop width a **Feedback** button (`MessageSquare` icon, top-right) opens a `role=dialog` named `Feedback`; it is absent at phone width. The close button closes it, and closing while a send is in flight is disabled.
- `F36.feedback-privacy`: the dialog's info button shows the consent tooltip: feedback and any email are sent to PostHog on submit, and this does not enable analytics. The privacy line warns against passwords, API keys and sensitive content.
- `F36.feedback-validate`: **Send feedback** stays disabled while the message is empty or whitespace, and while a non-empty email is invalid; the hint explains that the message is required and the email optional but valid. A whitespace-only email is treated as anonymous.
- `F36.feedback-send`: submitting a valid message POSTs the survey response to PostHog, shows `Feedback sent. Thank you!` in a `status`, and clears the message and email; a failed or unacknowledged request keeps the draft and shows `Could not send feedback. Please try again.` in an `alert`.
- `F36.feedback-consent`: feedback submission works when analytics consent is `denied` (it does not enable analytics), but is refused when telemetry is hard-disabled (`DO_NOT_TRACK=1`) or the build has no PostHog survey configured; those cases show the error alert and keep the draft.

## How to get to it (user POV)

- **Settings › Support & Donation**, direct URL `/settings/support`.
- The **Feedback** button at the top-right of the home screen
  (`/conversations`) at desktop width.

## Driving it with control-openhands

Preconditions:

- Baseline local backend; no LLM is needed.
- Copy checks need clipboard permission in the driven browser; the tool's
  `browser clipboard` reads what the Copy button wrote.
- A successful feedback send needs a build with `VITE_POSTHOG_SURVEY_ID` (and
  its PostHog project token) and network access to the PostHog host. Without
  them the send fails with the error alert; record that as the error branch and
  mark the success row `blocked`, never a pass.
- `DO_NOT_TRACK=1` (or the telemetry hard-disable switch) makes every feedback
  send fail; use it only for the disabled branch.

- **Support page (`F36.support`).** `control-openhands browser goto
  /settings/support`. `testid=support-settings-screen` is visible;
  `testid=support-email` reads the support address; `testid=support-sham-cash-id`
  reads the transfer ID; the page lists `Community channels` with the Telegram
  channel, support group and Facebook cards; `testid=support-thanks` and
  `testid=support-optional-note` are present. The settings nav entry reads
  `Support & Donation`.

- **Copy (`F36.copy`).** Click `testid=support-copy-email`; the button label
  becomes `Copied`, `browser clipboard` returns the same address as
  `testid=support-email`, and `browser toasts --history` has a `Copied` toast.
  After two seconds the label returns to `Copy`. Repeat with
  `testid=support-copy-sham-cash` and compare with
  `testid=support-sham-cash-id`. To see the failure branch, deny clipboard
  permission for the page (or override `navigator.clipboard.writeText` to
  reject) and click again: the error toast
  `Could not copy. Please select and copy manually.` appears and the label does
  not change.

- **Links (`F36.links`).** Read the `href` of the **Send email** link and the
  three community cards with `browser attr 'text=Send email' href` (or by their
  visible names). The mail link starts `mailto:` with the support address, and
  the cards point at the Telegram channel, group and Facebook URLs. Click one
  community card and use `browser wait-tab '<url regex>'` then `browser tab`
  to prove it opens in a new tab; close it afterwards.

- **Open the feedback modal (`F36.feedback-open`).** `browser goto
  /conversations`; click `role=button[name="Feedback"]`. A `role=dialog` named
  `Feedback` appears with the question, the info button, the message textarea,
  the optional email field and **Send feedback**. `browser viewport phone` and
  reload: the Feedback button is absent. Return to the desktop viewport.

- **Privacy and validation (`F36.feedback-privacy`, `F36.feedback-validate`).**
  Hover or focus the info button and `browser tooltip 'role=dialog >> role=button'`
  returns the consent text (move the pointer elsewhere and wait for the tooltip
  to detach before reading another). The message textarea is required and the
  email is not. With an empty message, **Send feedback** is disabled; type
  `QA feedback draft` and it enables; type `not-an-email` in the email field and
  it disables again; clear the email and it enables. The hint is attached to
  both fields through `aria-describedby`.

- **Send (`F36.feedback-send`).** With a configured PostHog survey, type
  `QA feedback from the verification run` and click **Send feedback**. A
  `status` reads `Feedback sent. Thank you!`, the message and email fields are
  empty, and the network log shows the survey-question request followed by a
  `/capture/` POST. Without a configured survey or without network, the same
  submit shows `role=alert` with `Could not send feedback. Please try again.`
  and the draft stays in the textarea.

- **Consent independence (`F36.feedback-consent`).** With telemetry consent
  denied (`openhands-telemetry-consent=denied`), a successful send still works
  and does not flip the consent value. With `DO_NOT_TRACK=1` in the launch
  environment, the same submit fails with the error alert. Record which
  environment the run used.

## Gotchas

- The Feedback button is desktop-only (`hidden md:flex`); a phone-width run
  cannot reach it. That is the intended layout, not a missing feature.
- Feedback submission is deliberately independent of analytics consent, but it
  is still hard-disabled by `DO_NOT_TRACK` and by a build without a PostHog
  survey. A failed send is not proof that the form is broken.
- The support page's copy buttons and the Telegram support card share the same
  constants in `src/constants/support.ts`; a change there must be checked on
  both pages.
- The email field is optional; a whitespace-only value is sent as anonymous and
  must not create a person profile.
- The info tooltip stays open while focused or hovered; move the pointer away
  and wait for `role=tooltip` to detach before reading another tooltip.
