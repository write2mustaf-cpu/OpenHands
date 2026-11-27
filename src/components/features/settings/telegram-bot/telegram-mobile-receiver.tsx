import { useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Bot,
  Check,
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MessageSquare,
  Play,
  Send,
  Square,
  Trash2,
} from "lucide-react";
import { BrandButton } from "#/components/features/settings/brand-button";
import { SettingsInput } from "#/components/features/settings/settings-input";
import { Typography } from "#/ui/typography";
import { cn } from "#/utils/utils";
import { useTelegramCopy } from "./telegram-copy";
import {
  TelegramApiError,
  telegramMobileReceiver,
} from "#/services/telegram-mobile-receiver";

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof TelegramApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function statusTone(state: string): string {
  switch (state) {
    case "running":
      return "bg-feedback-success";
    case "starting":
      return "bg-feedback-warning";
    case "error":
      return "bg-feedback-error";
    default:
      return "bg-muted";
  }
}

function formatTime(value: string | null, locale: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export default function TelegramMobileReceiver() {
  const copy = useTelegramCopy();
  const { i18n } = useTranslation();
  const locale = i18n.language || "en";
  const status = useSyncExternalStore(
    telegramMobileReceiver.subscribe,
    telegramMobileReceiver.getStatus,
    telegramMobileReceiver.getStatus,
  );
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  const hasToken = telegramMobileReceiver.hasToken();
  const active = status.state === "running" || status.state === "starting";
  const stateText =
    status.state === "running"
      ? copy.mobileRunning
      : status.state === "starting"
        ? copy.mobileStarting
        : status.state === "error"
          ? copy.statusError
          : copy.mobileStopped;

  const handleTest = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const bot = await telegramMobileReceiver.testToken(token || undefined);
      setFeedback({ tone: "ok", text: `${copy.testOk} @${bot.username}` });
    } catch (error) {
      setFeedback({
        tone: "error",
        text: errorMessage(error, copy.testFailed),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (!token.trim() && !hasToken) {
      setFeedback({ tone: "error", text: copy.mobileTokenRequired });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await telegramMobileReceiver.start(token || undefined);
      setToken("");
      setFeedback({ tone: "ok", text: copy.mobileStartOk });
    } catch (error) {
      setFeedback({
        tone: "error",
        text: errorMessage(error, copy.actionFailed),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStop = () => {
    telegramMobileReceiver.stop();
    setFeedback({ tone: "ok", text: copy.mobileStopOk });
  };

  const handleClear = () => {
    telegramMobileReceiver.clearToken();
    setToken("");
    setFeedback({ tone: "ok", text: copy.mobileCleared });
  };

  return (
    <div
      data-testid="telegram-mobile-receiver"
      className="flex max-w-3xl flex-col gap-5"
    >
      <p className="text-sm text-muted">{copy.mobileHint}</p>
      <p
        className="rounded-lg border border-border/70 bg-base-secondary/50 px-3 py-2 text-2xs text-muted"
        dir="auto"
      >
        {copy.mobileCommandsHint}
      </p>

      <section className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/10 via-surface to-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Send className="size-6" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "size-2.5 rounded-full",
                    statusTone(status.state),
                  )}
                  aria-hidden
                />
                <Typography.H3>{copy.mobileTitle}</Typography.H3>
                <span className="text-xs text-muted">{stateText}</span>
              </div>
              <p className="mt-1 text-xs text-muted" dir="auto">
                {status.bot
                  ? `${copy.mobileBot}: @${status.bot.username}`
                  : copy.mobileForegroundHint}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {active ? (
              <BrandButton
                type="button"
                variant="secondary"
                onClick={handleStop}
                startContent={<Square className="size-4" aria-hidden />}
              >
                {copy.mobileStop}
              </BrandButton>
            ) : (
              <BrandButton
                type="button"
                variant="primary"
                isDisabled={busy || (!token.trim() && !hasToken)}
                onClick={() => void handleStart()}
                startContent={
                  busy ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Play className="size-4" aria-hidden />
                  )
                }
              >
                {busy ? copy.mobileStarting : copy.mobileStart}
              </BrandButton>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-border/70 bg-base-secondary/60 p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <MessageSquare className="size-3.5" aria-hidden />
              <span>{copy.mobileReceived}</span>
            </div>
            <p className="mt-1 text-lg font-semibold text-contrast">
              {status.received}
            </p>
          </div>
          <div className="rounded-xl border border-border/70 bg-base-secondary/60 p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Bot className="size-3.5" aria-hidden />
              <span>{copy.mobileLastMessage}</span>
            </div>
            <p className="mt-1 truncate text-sm text-contrast" dir="auto">
              {status.lastMessage
                ? status.lastMessage.text
                : copy.mobileNoMessages}
            </p>
            {status.lastMessage ? (
              <p className="mt-1 text-2xs text-muted">
                @{status.lastMessage.from} ·{" "}
                {formatTime(status.lastMessage.at, locale)}
              </p>
            ) : null}
          </div>
        </div>

        {status.conversationId ? (
          <div className="mt-3 rounded-xl border border-border/70 bg-base-secondary/60 p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <MessageSquare className="size-3.5" aria-hidden />
              <span>{copy.mobileConversation}</span>
            </div>
            <p
              className="mt-1 truncate text-sm font-medium text-contrast"
              dir="auto"
            >
              {status.conversationTitle || status.conversationId}
            </p>
            <p
              className="mt-0.5 truncate font-mono text-2xs text-muted"
              dir="ltr"
            >
              {status.conversationId}
            </p>
            <Link
              to={`/conversations/${status.conversationId}`}
              className="mt-2 inline-block text-xs font-medium text-primary hover:underline"
            >
              {copy.mobileOpenConversation}
            </Link>
          </div>
        ) : null}

        {status.error ? (
          <p className="mt-4 rounded-lg border border-feedback-error/30 bg-feedback-error/10 px-3 py-2 text-xs text-feedback-error">
            {status.error}
          </p>
        ) : null}
      </section>

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-start gap-2">
          <KeyRound className="mt-0.5 size-4 text-text-tertiary" aria-hidden />
          <div>
            <Typography.H3>{copy.mobileTokenLabel}</Typography.H3>
            <p className="mt-1 text-xs text-muted">{copy.mobileTokenHelp}</p>
          </div>
        </div>

        <SettingsInput
          testId="telegram-mobile-token-input"
          name="telegram-mobile-token"
          label={copy.mobileTokenLabel}
          type={showToken ? "text" : "password"}
          value={token}
          placeholder={copy.tokenPlaceholder}
          onChange={setToken}
          inputDir="ltr"
          inputClassName="font-mono"
          hint={hasToken ? copy.mobileTokenSaved : copy.tokenHelp}
          startContent={
            <button
              type="button"
              onClick={() => setShowToken((value) => !value)}
              className="text-muted hover:text-contrast"
              aria-label={showToken ? "Hide token" : "Show token"}
            >
              {showToken ? (
                <EyeOff className="size-4" aria-hidden />
              ) : (
                <Eye className="size-4" aria-hidden />
              )}
            </button>
          }
        />

        {feedback ? (
          <p
            role={feedback.tone === "error" ? "alert" : "status"}
            className={cn(
              "rounded-lg border px-3 py-2 text-xs",
              feedback.tone === "ok"
                ? "border-feedback-success/30 bg-feedback-success/10 text-feedback-success"
                : "border-feedback-error/30 bg-feedback-error/10 text-feedback-error",
            )}
          >
            {feedback.text}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <BrandButton
            type="button"
            variant="secondary"
            isDisabled={busy || active}
            onClick={() => void handleTest()}
            startContent={<Check className="size-4" aria-hidden />}
          >
            {copy.mobileTest}
          </BrandButton>
          {hasToken ? (
            <BrandButton
              type="button"
              variant="ghost-danger"
              isDisabled={busy}
              onClick={handleClear}
              startContent={<Trash2 className="size-4" aria-hidden />}
            >
              {copy.mobileClear}
            </BrandButton>
          ) : null}
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-base-secondary/50 p-3 text-xs text-muted">
          {status.state === "error" ? (
            <CircleAlert
              className="mt-0.5 size-4 shrink-0 text-feedback-error"
              aria-hidden
            />
          ) : (
            <CircleCheck
              className="mt-0.5 size-4 shrink-0 text-feedback-success"
              aria-hidden
            />
          )}
          <span>{copy.mobileForegroundHint}</span>
        </div>
      </section>
    </div>
  );
}
