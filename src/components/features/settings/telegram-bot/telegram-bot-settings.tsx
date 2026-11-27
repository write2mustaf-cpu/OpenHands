import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Bot,
  Check,
  CircleAlert,
  CircleCheck,
  CircleStop,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Share2,
  KeyRound,
  Loader2,
  Mail,
  Play,
  Plug,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Unplug,
  Users,
  Zap,
} from "lucide-react";
import { BrandButton } from "#/components/features/settings/brand-button";
import { SettingsInput } from "#/components/features/settings/settings-input";
import { SettingsSwitch } from "#/components/features/settings/settings-switch";
import { Typography } from "#/ui/typography";
import { cn } from "#/utils/utils";
import { formControlSettingsFieldClassName } from "#/utils/form-control-classes";
import { copyToClipboard } from "#/utils/copy-to-clipboard";
import {
  displayErrorToast,
  displaySuccessToast,
} from "#/utils/custom-toast-handlers";
import { useActiveBackend } from "#/contexts/active-backend-context";
import {
  useTelegramEventStream,
  useTelegramMutations,
  useTelegramState,
} from "#/hooks/query/use-telegram-bot";
import { TelegramServiceError } from "#/api/telegram-service/telegram-service.api";
import type {
  TelegramConnectionStatus,
  TelegramTask,
  TelegramTaskStatus,
} from "#/api/telegram-service/telegram-service.types";
import {
  FACEBOOK_URL,
  SHAM_CASH_SUPPORT_ID,
  SUPPORT_EMAIL,
  TELEGRAM_CHANNEL_URL,
  TELEGRAM_GROUP_URL,
} from "#/constants/support";
import { useTelegramCopy } from "./telegram-copy";
import type { TelegramCopy } from "./telegram-copy";
import TelegramMobileReceiver from "./telegram-mobile-receiver";
import { isNativePlatform } from "#/lib/native-platform";

type FeedbackTone = "ok" | "error";
interface Feedback {
  tone: FeedbackTone;
  text: string;
}

function parseIds(value: string): number[] {
  return [
    ...new Set(
      value
        .split(/[\s,;]+/)
        .map((entry) => Number.parseInt(entry.trim(), 10))
        .filter((entry) => Number.isSafeInteger(entry) && entry > 0),
    ),
  ];
}

function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m ${String(secs).padStart(2, "0")}s`;
  return `${secs}s`;
}

function formatDateTime(value: string | null, locale: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function errorMessage(error: unknown, copy: TelegramCopy): string {
  if (error instanceof TelegramServiceError) {
    if (error.code === "invalid_token_format") return copy.tokenInvalid;
    if (error.code === "timeout") return copy.timeout;
    if (error.code === "unreachable") return copy.unreachable;
    return error.message;
  }
  return error instanceof Error ? error.message : copy.actionFailed;
}

function statusCopy(copy: TelegramCopy, status: TelegramTaskStatus): string {
  switch (status) {
    case "queued":
      return copy.statusQueued;
    case "running":
      return copy.statusRunning;
    case "completed":
      return copy.statusCompleted;
    case "failed":
      return copy.statusFailed;
    case "cancelled":
      return copy.statusCancelled;
    default:
      return copy.statusInterrupted;
  }
}

function statusTone(status: TelegramTaskStatus): string {
  switch (status) {
    case "completed":
      return "bg-feedback-success/10 text-feedback-success";
    case "failed":
      return "bg-feedback-error/10 text-feedback-error";
    case "cancelled":
    case "interrupted":
      return "bg-feedback-warning/10 text-feedback-warning";
    case "running":
      return "bg-primary/10 text-primary";
    default:
      return "bg-interactive-hover text-muted";
  }
}

function connectionCopy(
  copy: TelegramCopy,
  connection: TelegramConnectionStatus,
  configured: boolean,
): string {
  if (!configured) return copy.statusNotConfigured;
  switch (connection) {
    case "connected":
      return copy.statusConnected;
    case "connecting":
      return copy.statusConnecting;
    case "error":
      return copy.statusError;
    default:
      return copy.statusDisconnected;
  }
}

function connectionTone(
  connection: TelegramConnectionStatus,
  configured: boolean,
): string {
  if (!configured) return "bg-muted";
  switch (connection) {
    case "connected":
      return "bg-feedback-success";
    case "connecting":
      return "bg-feedback-warning";
    case "error":
      return "bg-feedback-error";
    default:
      return "bg-muted";
  }
}

function SectionCard({
  testId,
  title,
  hint,
  icon,
  action,
  children,
}: React.PropsWithChildren<{
  testId: string;
  title: string;
  hint?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}>) {
  return (
    <section
      data-testid={testId}
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          {icon ? (
            <span className="mt-0.5 text-text-tertiary">{icon}</span>
          ) : null}
          <div className="min-w-0">
            <Typography.H3>{title}</Typography.H3>
            {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function FeedbackLine({ feedback }: { feedback: Feedback }) {
  return (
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
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-border/70 bg-base-secondary/60 p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        <span>{label}</span>
      </div>
      <p
        className="mt-1 truncate text-lg font-semibold text-contrast"
        dir="auto"
      >
        {value}
      </p>
    </div>
  );
}

function StatusBadge({
  copy,
  status,
}: {
  copy: TelegramCopy;
  status: TelegramTaskStatus;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-2xs font-medium",
        statusTone(status),
      )}
    >
      {statusCopy(copy, status)}
    </span>
  );
}

function LoadingState() {
  return (
    <div
      data-testid="telegram-settings-loading"
      className="flex max-w-5xl flex-col gap-4"
    >
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="h-40 animate-pulse rounded-xl border border-border bg-surface"
        />
      ))}
    </div>
  );
}

export default function TelegramBotSettings() {
  const copy = useTelegramCopy();
  const { i18n } = useTranslation();
  const locale = i18n.language || "en";
  const { backend } = useActiveBackend();
  const isLocal = backend.kind === "local";
  const query = useTelegramState();
  const mutations = useTelegramMutations();
  useTelegramEventStream(isLocal && Boolean(query.data));

  const state = query.data;
  const config = state?.config;

  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [connectionFeedback, setConnectionFeedback] = useState<Feedback | null>(
    null,
  );
  const [confirmRemove, setConfirmRemove] = useState(false);

  const [admins, setAdmins] = useState("");
  const [allowed, setAllowed] = useState("");
  const [openAccess, setOpenAccess] = useState(false);
  const [accessDirty, setAccessDirty] = useState(false);
  const [accessFeedback, setAccessFeedback] = useState<Feedback | null>(null);

  const [workspace, setWorkspace] = useState("");
  const [maxConcurrent, setMaxConcurrent] = useState("2");
  const [taskTimeout, setTaskTimeout] = useState("30");
  const [language, setLanguage] = useState<"auto" | "ar" | "en">("auto");
  const [autoStart, setAutoStart] = useState(true);
  const [runtimeDirty, setRuntimeDirty] = useState(false);
  const [runtimeFeedback, setRuntimeFeedback] = useState<Feedback | null>(null);

  const [pairingRole, setPairingRole] = useState<"user" | "admin">("user");
  const [pairing, setPairing] = useState<{
    code: string;
    expiresAt: string;
  } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!config || accessDirty) return;
    setAdmins(config.adminUserIds.join(", "));
    setAllowed(config.allowedUserIds.join(", "));
    setOpenAccess(config.openAccess);
  }, [
    config?.adminUserIds.join(","),
    config?.allowedUserIds.join(","),
    config?.openAccess,
    accessDirty,
  ]);

  useEffect(() => {
    if (!config || runtimeDirty) return;
    setWorkspace(config.defaultWorkspace);
    setMaxConcurrent(String(config.maxConcurrentTasks));
    setTaskTimeout(String(config.taskTimeoutMinutes));
    setLanguage(config.language);
    setAutoStart(config.autoStart);
  }, [
    config?.defaultWorkspace,
    config?.maxConcurrentTasks,
    config?.taskTimeoutMinutes,
    config?.language,
    config?.autoStart,
    runtimeDirty,
  ]);

  const copyValue = async (value: string, key: string) => {
    const ok = await copyToClipboard(value);
    if (!ok) {
      displayErrorToast(copy.actionFailed);
      return;
    }
    setCopied(key);
    displaySuccessToast(copy.copied);
    window.setTimeout(() => setCopied(null), 2000);
  };

  const handleTest = async () => {
    setConnectionFeedback(null);
    try {
      const result = await mutations.testToken.mutateAsync(
        token.trim() || undefined,
      );
      setConnectionFeedback({
        tone: "ok",
        text: `${copy.testOk} @${result.bot.username}`,
      });
    } catch (error) {
      setConnectionFeedback({
        tone: "error",
        text: errorMessage(error, copy),
      });
    }
  };

  const handleSaveToken = async () => {
    if (!token.trim()) {
      setConnectionFeedback({ tone: "error", text: copy.tokenRequired });
      return;
    }
    setConnectionFeedback(null);
    try {
      const result = await mutations.saveToken.mutateAsync(token.trim());
      setToken("");
      setConnectionFeedback({
        tone: "ok",
        text: `${copy.saved} @${result.bot.username}`,
      });
      displaySuccessToast(copy.saved);
    } catch (error) {
      setConnectionFeedback({
        tone: "error",
        text: errorMessage(error, copy),
      });
    }
  };

  const handleConnect = async () => {
    setConnectionFeedback(null);
    try {
      await mutations.connect.mutateAsync();
      setConnectionFeedback({ tone: "ok", text: copy.connected });
    } catch (error) {
      setConnectionFeedback({
        tone: "error",
        text: errorMessage(error, copy),
      });
    }
  };

  const handleDisconnect = async () => {
    setConnectionFeedback(null);
    try {
      await mutations.disconnect.mutateAsync();
      setConnectionFeedback({ tone: "ok", text: copy.disconnected });
    } catch (error) {
      setConnectionFeedback({
        tone: "error",
        text: errorMessage(error, copy),
      });
    }
  };

  const handleRemoveToken = async () => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      window.setTimeout(() => setConfirmRemove(false), 4000);
      return;
    }
    setConfirmRemove(false);
    setConnectionFeedback(null);
    try {
      await mutations.removeToken.mutateAsync();
      setConnectionFeedback({ tone: "ok", text: copy.removed });
    } catch (error) {
      setConnectionFeedback({
        tone: "error",
        text: errorMessage(error, copy),
      });
    }
  };

  const handleSaveAccess = async () => {
    setAccessFeedback(null);
    try {
      await mutations.updateConfig.mutateAsync({
        adminUserIds: parseIds(admins),
        allowedUserIds: parseIds(allowed),
        openAccess,
      });
      setAccessDirty(false);
      setAccessFeedback({ tone: "ok", text: copy.configSaved });
      displaySuccessToast(copy.configSaved);
    } catch (error) {
      setAccessFeedback({
        tone: "error",
        text: errorMessage(error, copy),
      });
    }
  };

  const handleSaveRuntime = async () => {
    setRuntimeFeedback(null);
    const concurrent = Number.parseInt(maxConcurrent, 10);
    const timeout = Number.parseInt(taskTimeout, 10);
    if (!Number.isFinite(concurrent) || concurrent < 1 || concurrent > 5) {
      setRuntimeFeedback({ tone: "error", text: copy.maxConcurrentHint });
      return;
    }
    if (!Number.isFinite(timeout) || timeout < 5 || timeout > 240) {
      setRuntimeFeedback({ tone: "error", text: copy.taskTimeoutHint });
      return;
    }
    try {
      await mutations.updateConfig.mutateAsync({
        defaultWorkspace: workspace.trim(),
        maxConcurrentTasks: concurrent,
        taskTimeoutMinutes: timeout,
        language,
        autoStart,
      });
      setRuntimeDirty(false);
      setRuntimeFeedback({ tone: "ok", text: copy.configSaved });
      displaySuccessToast(copy.configSaved);
    } catch (error) {
      setRuntimeFeedback({
        tone: "error",
        text: errorMessage(error, copy),
      });
    }
  };

  const handleGeneratePairing = async () => {
    try {
      const result = await mutations.createPairingCode.mutateAsync(pairingRole);
      setPairing({ code: result.code, expiresAt: result.expiresAt });
    } catch (error) {
      displayErrorToast(errorMessage(error, copy));
    }
  };

  const handleCancel = async (task: TelegramTask) => {
    try {
      await mutations.cancelTask.mutateAsync(task.id);
      displaySuccessToast(copy.taskCancelled);
    } catch (error) {
      displayErrorToast(errorMessage(error, copy));
    }
  };

  const handleRetry = async (task: TelegramTask) => {
    try {
      await mutations.retryTask.mutateAsync(task.id);
      displaySuccessToast(copy.taskRetried);
    } catch (error) {
      displayErrorToast(errorMessage(error, copy));
    }
  };

  const busy =
    mutations.testToken.isPending ||
    mutations.saveToken.isPending ||
    mutations.connect.isPending ||
    mutations.disconnect.isPending ||
    mutations.removeToken.isPending;

  if (isNativePlatform()) {
    return <TelegramMobileReceiver />;
  }

  if (!isLocal) {
    return (
      <div
        data-testid="telegram-settings-unavailable"
        className="flex max-w-2xl flex-col gap-3 rounded-xl border border-border bg-surface p-6"
      >
        <div className="flex items-center gap-2">
          <Bot className="size-5 text-text-tertiary" aria-hidden />
          <Typography.H2>{copy.localOnlyTitle}</Typography.H2>
        </div>
        <p className="text-sm text-muted">{copy.localOnlyBody}</p>
      </div>
    );
  }

  if (query.isLoading) return <LoadingState />;

  if (query.isError || !state) {
    return (
      <div
        data-testid="telegram-settings-error"
        className="flex max-w-2xl flex-col gap-3 rounded-xl border border-feedback-error/30 bg-feedback-error/10 p-5"
      >
        <div className="flex items-center gap-2 text-feedback-error">
          <CircleAlert className="size-5" aria-hidden />
          <Typography.H3>{copy.loadFailed}</Typography.H3>
        </div>
        <p className="text-xs text-feedback-error">
          {errorMessage(query.error, copy)}
        </p>
        <BrandButton
          type="button"
          variant="secondary"
          onClick={() => void query.refetch()}
          startContent={<RefreshCw className="size-4" aria-hidden />}
        >
          {copy.retryLoad}
        </BrandButton>
      </div>
    );
  }

  const connectionText = connectionCopy(
    copy,
    state.connection,
    state.configured,
  );
  const botHandle = state.bot?.username
    ? `@${state.bot.username}`
    : copy.statusNotConfigured;

  return (
    <div
      data-testid="telegram-settings-screen"
      className="flex max-w-5xl flex-col gap-5"
    >
      <p className="max-w-3xl text-sm text-muted">{copy.intro}</p>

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
                    connectionTone(state.connection, state.configured),
                  )}
                  aria-hidden
                />
                <Typography.H3>{botHandle}</Typography.H3>
                <span className="text-xs text-muted">{connectionText}</span>
              </div>
              <p className="mt-1 text-xs text-muted">
                {state.botLink ? state.botLink : copy.connectionHint}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {state.botLink ? (
              <a
                href={state.botLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-input bg-base-secondary px-3 text-sm text-contrast hover:bg-surface-raised"
              >
                <ExternalLink className="size-4" aria-hidden />
                {copy.openBot}
              </a>
            ) : null}
            {state.configured ? (
              <BrandButton
                type="button"
                variant="secondary"
                isDisabled={busy}
                onClick={() => void handleDisconnect()}
                startContent={<Unplug className="size-4" aria-hidden />}
              >
                {copy.disconnect}
              </BrandButton>
            ) : null}
            {state.configured && state.connection !== "connected" ? (
              <BrandButton
                type="button"
                variant="primary"
                isDisabled={busy}
                onClick={() => void handleConnect()}
                startContent={<Plug className="size-4" aria-hidden />}
              >
                {copy.connect}
              </BrandButton>
            ) : null}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat
            icon={<Clock className="size-3.5" aria-hidden />}
            label={copy.uptime}
            value={formatUptime(state.uptimeSeconds)}
          />
          <Stat
            icon={<Zap className="size-3.5" aria-hidden />}
            label={copy.activeTasks}
            value={String(state.stats.activeTasks)}
          />
          <Stat
            icon={<RefreshCw className="size-3.5" aria-hidden />}
            label={copy.queuedTasks}
            value={String(state.stats.queuedTasks)}
          />
          <Stat
            icon={<Users className="size-3.5" aria-hidden />}
            label={copy.users}
            value={
              state.stats.users === null
                ? copy.openAccessUsers
                : String(state.stats.users)
            }
          />
        </div>

        {state.lastError ? (
          <p className="mt-4 rounded-lg border border-feedback-error/30 bg-feedback-error/10 px-3 py-2 text-xs text-feedback-error">
            {state.lastError}
          </p>
        ) : null}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard
          testId="telegram-connection-card"
          title={copy.connectionTitle}
          hint={copy.connectionHint}
          icon={<KeyRound className="size-4" aria-hidden />}
        >
          <div className="flex flex-col gap-3">
            <SettingsInput
              testId="telegram-token-input"
              name="telegram-token"
              label={copy.tokenLabel}
              type={showToken ? "text" : "password"}
              value={token}
              placeholder={copy.tokenPlaceholder}
              onChange={setToken}
              inputDir="ltr"
              inputClassName="font-mono"
              hint={copy.tokenHelp}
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
            {config?.hasToken ? (
              <p className="text-xs text-muted">
                {copy.tokenSavedAt}:{" "}
                {formatDateTime(config.tokenUpdatedAt, locale)}
              </p>
            ) : null}
            {connectionFeedback ? (
              <FeedbackLine feedback={connectionFeedback} />
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <BrandButton
                type="button"
                variant="secondary"
                isDisabled={busy}
                onClick={() => void handleTest()}
                startContent={
                  mutations.testToken.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Plug className="size-4" aria-hidden />
                  )
                }
              >
                {mutations.testToken.isPending
                  ? copy.testing
                  : copy.testConnection}
              </BrandButton>
              <BrandButton
                type="button"
                variant="primary"
                isDisabled={busy}
                onClick={() => void handleSaveToken()}
                startContent={
                  mutations.saveToken.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Check className="size-4" aria-hidden />
                  )
                }
              >
                {mutations.saveToken.isPending
                  ? copy.saving
                  : copy.saveAndConnect}
              </BrandButton>
              {config?.hasToken ? (
                <BrandButton
                  type="button"
                  variant="ghost-danger"
                  isDisabled={busy}
                  onClick={() => void handleRemoveToken()}
                  startContent={<Trash2 className="size-4" aria-hidden />}
                >
                  {confirmRemove ? `${copy.removeToken}?` : copy.removeToken}
                </BrandButton>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <a
                href="https://t.me/BotFather"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                {copy.botFather}
                <ExternalLink className="size-3" aria-hidden />
              </a>
              <span aria-hidden>·</span>
              <span>{copy.idHint}</span>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          testId="telegram-access-card"
          title={copy.accessTitle}
          hint={copy.accessHint}
          icon={<ShieldCheck className="size-4" aria-hidden />}
        >
          <div className="flex flex-col gap-3">
            <SettingsInput
              testId="telegram-admin-ids"
              name="telegram-admin-ids"
              label={copy.adminIds}
              type="text"
              value={admins}
              hint={copy.adminIdsHint}
              inputDir="ltr"
              onChange={(value) => {
                setAdmins(value);
                setAccessDirty(true);
              }}
            />
            <SettingsInput
              testId="telegram-allowed-ids"
              name="telegram-allowed-ids"
              label={copy.allowedIds}
              type="text"
              value={allowed}
              hint={copy.allowedIdsHint}
              inputDir="ltr"
              onChange={(value) => {
                setAllowed(value);
                setAccessDirty(true);
              }}
            />
            <SettingsSwitch
              testId="telegram-open-access"
              isToggled={openAccess}
              onToggle={(value) => {
                setOpenAccess(value);
                setAccessDirty(true);
              }}
            >
              {copy.openAccess}
            </SettingsSwitch>
            {openAccess ? (
              <p className="rounded-lg border border-feedback-warning/30 bg-feedback-warning/10 px-3 py-2 text-xs text-feedback-warning">
                {copy.openAccessWarning}
              </p>
            ) : null}
            {accessFeedback ? <FeedbackLine feedback={accessFeedback} /> : null}
            <div className="flex flex-wrap items-center gap-2">
              <BrandButton
                type="button"
                variant="primary"
                isDisabled={mutations.updateConfig.isPending}
                onClick={() => void handleSaveAccess()}
              >
                {mutations.updateConfig.isPending
                  ? copy.saving
                  : copy.saveAccess}
              </BrandButton>
            </div>

            <div className="mt-2 border-t border-border pt-3">
              <p className="text-sm font-medium text-contrast">
                {copy.pairingTitle}
              </p>
              <p className="mt-1 text-xs text-muted">{copy.pairingHint}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  value={pairingRole}
                  onChange={(event) =>
                    setPairingRole(event.target.value as "user" | "admin")
                  }
                  className={cn(formControlSettingsFieldClassName, "max-w-40")}
                  aria-label={copy.pairingRole}
                >
                  <option value="user">{copy.roleUser}</option>
                  <option value="admin">{copy.roleAdmin}</option>
                </select>
                <BrandButton
                  type="button"
                  variant="secondary"
                  isDisabled={mutations.createPairingCode.isPending}
                  onClick={() => void handleGeneratePairing()}
                  startContent={<KeyRound className="size-4" aria-hidden />}
                >
                  {copy.generateCode}
                </BrandButton>
              </div>
              {pairing ? (
                <div className="mt-3 flex flex-col gap-2 rounded-lg border border-border bg-base-secondary p-3">
                  <span className="text-xs text-muted">{copy.pairingCode}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <code
                      dir="ltr"
                      className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-lg tracking-widest text-contrast"
                    >
                      {pairing.code}
                    </code>
                    <BrandButton
                      type="button"
                      variant="secondary"
                      onClick={() => void copyValue(pairing.code, "pairing")}
                      startContent={
                        copied === "pairing" ? (
                          <Check className="size-4" aria-hidden />
                        ) : (
                          <Copy className="size-4" aria-hidden />
                        )
                      }
                    >
                      {copied === "pairing" ? copy.copied : copy.copyCode}
                    </BrandButton>
                  </div>
                  <p className="text-xs text-muted">
                    {copy.pairingExpires}:{" "}
                    {formatDateTime(pairing.expiresAt, locale)}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        testId="telegram-runtime-card"
        title={copy.runtimeTitle}
        hint={copy.runtimeHint}
        icon={<Play className="size-4" aria-hidden />}
      >
        <div className="grid gap-3 md:grid-cols-2">
          <SettingsInput
            testId="telegram-workspace"
            name="telegram-workspace"
            label={copy.workspaceLabel}
            type="text"
            value={workspace}
            hint={copy.workspaceHint}
            inputDir="ltr"
            inputClassName="font-mono text-xs"
            onChange={(value) => {
              setWorkspace(value);
              setRuntimeDirty(true);
            }}
          />
          <div className="grid grid-cols-2 gap-3">
            <SettingsInput
              testId="telegram-max-concurrent"
              name="telegram-max-concurrent"
              label={copy.maxConcurrent}
              type="number"
              min={1}
              max={5}
              value={maxConcurrent}
              hint={copy.maxConcurrentHint}
              inputDir="ltr"
              onChange={(value) => {
                setMaxConcurrent(value);
                setRuntimeDirty(true);
              }}
            />
            <SettingsInput
              testId="telegram-task-timeout"
              name="telegram-task-timeout"
              label={copy.taskTimeout}
              type="number"
              min={5}
              max={240}
              value={taskTimeout}
              hint={copy.taskTimeoutHint}
              inputDir="ltr"
              onChange={(value) => {
                setTaskTimeout(value);
                setRuntimeDirty(true);
              }}
            />
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-2.5">
            <span className="text-sm">{copy.languageLabel}</span>
            <select
              value={language}
              onChange={(event) => {
                setLanguage(event.target.value as "auto" | "ar" | "en");
                setRuntimeDirty(true);
              }}
              className={formControlSettingsFieldClassName}
            >
              <option value="auto">{copy.languageAuto}</option>
              <option value="ar">{copy.languageArabic}</option>
              <option value="en">{copy.languageEnglish}</option>
            </select>
          </label>
          <div className="flex items-end pb-2">
            <SettingsSwitch
              testId="telegram-auto-start"
              isToggled={autoStart}
              onToggle={(value) => {
                setAutoStart(value);
                setRuntimeDirty(true);
              }}
            >
              {copy.autoStart}
            </SettingsSwitch>
          </div>
        </div>
        {runtimeFeedback ? <FeedbackLine feedback={runtimeFeedback} /> : null}
        <div className="flex flex-wrap items-center gap-2">
          <BrandButton
            type="button"
            variant="primary"
            isDisabled={mutations.updateConfig.isPending}
            onClick={() => void handleSaveRuntime()}
          >
            {mutations.updateConfig.isPending ? copy.saving : copy.saveRuntime}
          </BrandButton>
          <span className="text-xs text-muted">
            {copy.model}:{" "}
            <code dir="ltr">{state.bot?.firstName ?? copy.noModel}</code>
          </span>
        </div>
      </SectionCard>

      <SectionCard
        testId="telegram-tasks-card"
        title={copy.tasksTitle}
        hint={copy.tasksHint}
        icon={<CircleCheck className="size-4" aria-hidden />}
        action={
          <BrandButton
            type="button"
            variant="secondary"
            onClick={() => void query.refetch()}
            startContent={<RefreshCw className="size-4" aria-hidden />}
          >
            {copy.refresh}
          </BrandButton>
        }
      >
        {state.tasks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-base-secondary/50 px-4 py-8 text-center text-sm text-muted">
            {copy.noTasks}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {state.tasks.slice(0, 12).map((task) => (
              <li
                key={task.id}
                className="flex flex-col gap-2 rounded-lg border border-border bg-base-secondary/60 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge copy={copy} status={task.status} />
                      <code dir="ltr" className="text-xs text-muted">
                        #{task.shortId}
                      </code>
                      <span className="text-xs text-muted" dir="auto">
                        {copy.taskUser}:{" "}
                        {task.username ? `@${task.username}` : task.userId}
                      </span>
                      {task.queuePosition ? (
                        <span className="text-xs text-muted">
                          {copy.queuePosition}: {task.queuePosition}
                        </span>
                      ) : null}
                    </div>
                    <p
                      className="mt-1 line-clamp-2 text-sm text-contrast"
                      dir="auto"
                    >
                      {task.prompt}
                    </p>
                    {task.lastAction ? (
                      <p className="mt-1 text-xs text-muted" dir="auto">
                        {task.lastAction}
                      </p>
                    ) : null}
                    {task.error ? (
                      <p
                        className="mt-1 line-clamp-2 text-xs text-feedback-error"
                        dir="auto"
                      >
                        {task.error}
                      </p>
                    ) : null}
                    {task.files.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {task.files.slice(0, 6).map((file) => (
                          <code
                            key={file}
                            dir="ltr"
                            className="rounded bg-surface-raised px-1.5 py-0.5 text-2xs text-muted"
                          >
                            {file}
                          </code>
                        ))}
                        {task.files.length > 6 ? (
                          <span className="text-2xs text-muted">
                            +{task.files.length - 6}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {task.status === "running" || task.status === "queued" ? (
                      <BrandButton
                        type="button"
                        variant="secondary"
                        onClick={() => void handleCancel(task)}
                        startContent={
                          <CircleStop className="size-4" aria-hidden />
                        }
                      >
                        {copy.cancel}
                      </BrandButton>
                    ) : null}
                    {task.status === "failed" ||
                    task.status === "cancelled" ||
                    task.status === "interrupted" ? (
                      <BrandButton
                        type="button"
                        variant="secondary"
                        onClick={() => void handleRetry(task)}
                        startContent={
                          <RefreshCw className="size-4" aria-hidden />
                        }
                      >
                        {copy.retry}
                      </BrandButton>
                    ) : null}
                    {task.conversationId ? (
                      <Link
                        to={`/conversations/${task.conversationId}`}
                        className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-input bg-base-secondary px-3 text-xs text-contrast hover:bg-surface-raised"
                      >
                        {copy.openConversation}
                        <ExternalLink className="size-3" aria-hidden />
                      </Link>
                    ) : null}
                  </div>
                </div>
                <p className="text-2xs text-muted" dir="ltr">
                  {formatDateTime(task.createdAt, locale)}
                  {task.finishedAt
                    ? ` → ${formatDateTime(task.finishedAt, locale)}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        testId="telegram-activity-card"
        title={copy.activityTitle}
        hint={copy.activityHint}
        icon={<Zap className="size-4" aria-hidden />}
      >
        {state.logs.length === 0 ? (
          <p className="text-sm text-muted">{copy.noActivity}</p>
        ) : (
          <ul className="max-h-72 overflow-auto rounded-lg border border-border bg-base-secondary/60 p-2 font-mono text-2xs">
            {state.logs
              .slice()
              .reverse()
              .slice(0, 80)
              .map((line, index) => (
                <li
                  key={`${line.timestamp}-${index}`}
                  className="flex gap-2 border-b border-border/50 px-1 py-1 last:border-0"
                >
                  <span className="shrink-0 text-muted" dir="ltr">
                    {line.timestamp.slice(11, 19)}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 uppercase",
                      line.level === "error"
                        ? "text-feedback-error"
                        : line.level === "warn"
                          ? "text-feedback-warning"
                          : line.level === "debug"
                            ? "text-muted"
                            : "text-feedback-success",
                    )}
                  >
                    {line.level}
                  </span>
                  <span
                    className="min-w-0 break-words text-contrast"
                    dir="auto"
                  >
                    {line.message}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        testId="telegram-support-card"
        title={copy.supportTitle}
        hint={copy.supportHint}
        icon={<Users className="size-4" aria-hidden />}
      >
        <div className="grid gap-2 sm:grid-cols-3">
          <a
            href={TELEGRAM_CHANNEL_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-sm text-contrast hover:bg-surface-raised"
          >
            <span className="inline-flex items-center gap-2">
              <Send className="size-4" aria-hidden />
              {copy.channel}
            </span>
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </a>
          <a
            href={TELEGRAM_GROUP_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-sm text-contrast hover:bg-surface-raised"
          >
            <span className="inline-flex items-center gap-2">
              <Users className="size-4" aria-hidden />
              {copy.group}
            </span>
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </a>
          <a
            href={FACEBOOK_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-sm text-contrast hover:bg-surface-raised"
          >
            <span className="inline-flex items-center gap-2">
              <Share2 className="size-4" aria-hidden />
              {copy.facebook}
            </span>
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <code
            dir="ltr"
            className="rounded-lg border border-border bg-base-secondary px-3 py-2 font-mono text-xs text-contrast"
          >
            {SHAM_CASH_SUPPORT_ID}
          </code>
          <BrandButton
            type="button"
            variant="secondary"
            onClick={() => void copyValue(SHAM_CASH_SUPPORT_ID, "shamcash")}
            startContent={
              copied === "shamcash" ? (
                <Check className="size-4" aria-hidden />
              ) : (
                <Copy className="size-4" aria-hidden />
              )
            }
          >
            {copied === "shamcash" ? copy.copied : copy.copy}
          </BrandButton>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-input bg-base-secondary px-3 text-sm text-contrast hover:bg-surface-raised"
          >
            <Mail className="size-4" aria-hidden />
            {copy.email}
          </a>
        </div>
      </SectionCard>

      <section className="flex items-start gap-3 rounded-xl border border-border bg-surface p-5">
        <ShieldCheck
          className="mt-0.5 size-5 shrink-0 text-feedback-success"
          aria-hidden
        />
        <div>
          <Typography.H3>{copy.securityTitle}</Typography.H3>
          <p className="mt-1 text-sm text-muted">{copy.securityBody}</p>
        </div>
      </section>
    </div>
  );
}
