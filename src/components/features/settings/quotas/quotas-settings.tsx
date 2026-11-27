import { useEffect, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import {
  CircleAlert,
  CircleCheck,
  Clock,
  Download,
  Hammer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Typography } from "#/ui/typography";
import { cn, downloadBlob } from "#/utils/utils";
import { BrandButton } from "#/components/features/settings/brand-button";
import { useQuota } from "#/hooks/use-quota";
import { refreshQuota } from "#/services/quota-service";
import type {
  QuotaBucketSnapshot,
  QuotaHistoryEntry,
} from "#/services/quota-service";
import { useQuotaCopy } from "./quota-copy";

function formatCountdown(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1_000));
  const hours = Math.floor(total / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function bucketTone(bucket: QuotaBucketSnapshot): {
  text: "available" | "nearLimit" | "exhausted";
  bar: string;
  badge: string;
} {
  if (bucket.remaining <= 0) {
    return {
      text: "exhausted",
      bar: "bg-feedback-error",
      badge:
        "border-feedback-error/30 bg-feedback-error/10 text-feedback-error",
    };
  }
  if (bucket.remaining <= Math.max(1, Math.ceil(bucket.limit * 0.2))) {
    return {
      text: "nearLimit",
      bar: "bg-feedback-warning",
      badge:
        "border-feedback-warning/30 bg-feedback-warning/10 text-feedback-warning",
    };
  }
  return {
    text: "available",
    bar: "bg-feedback-success",
    badge:
      "border-feedback-success/30 bg-feedback-success/10 text-feedback-success",
  };
}

function formatResetAt(at: number, language: string): string {
  if (!Number.isFinite(at) || at <= 0) return "—";
  return new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(at));
}

function formatHistoryTime(at: number, language: string): string {
  return new Intl.DateTimeFormat(language, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(at));
}

function QuotaHistory({
  entries,
  language,
}: {
  entries: QuotaHistoryEntry[];
  language: string;
}) {
  const copy = useQuotaCopy();
  const newestFirst = [...entries].reverse();

  return (
    <section
      data-testid="quota-history"
      className="rounded-2xl border border-border bg-surface p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <Typography.H3>{copy.historyTitle}</Typography.H3>
        <span className="rounded-full border border-border px-2 py-0.5 text-2xs text-muted">
          {entries.length}
        </span>
      </div>
      {newestFirst.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{copy.historyEmpty}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {newestFirst.map((entry) => {
            const kindLabel =
              entry.kind === "create"
                ? copy.historyCreate
                : entry.kind === "build"
                  ? copy.historyBuild
                  : copy.historyAll;
            const actionLabel =
              entry.action === "charged"
                ? copy.historyCharged
                : entry.action === "released"
                  ? copy.historyReleased
                  : copy.historyReset;
            return (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-lg bg-base-secondary/40 px-3 py-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      entry.action === "charged"
                        ? "bg-feedback-success"
                        : entry.action === "released"
                          ? "bg-feedback-warning"
                          : "bg-primary",
                    )}
                    aria-hidden
                  />
                  <span className="truncate text-contrast">{actionLabel}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {kindLabel}
                  </span>
                </span>
                <time
                  dateTime={new Date(entry.at).toISOString()}
                  className="shrink-0 text-xs text-muted"
                >
                  {formatHistoryTime(entry.at, language)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function QuotaCard({
  bucket,
  kind,
  title,
  description,
  icon,
  resetIn,
  resetAt,
}: {
  bucket: QuotaBucketSnapshot;
  kind: "create" | "build";
  title: string;
  description: string;
  icon: React.ReactNode;
  resetIn: string;
  resetAt: string;
}) {
  const copy = useQuotaCopy();
  const tone = bucketTone(bucket);
  const usedPercent = Math.min(
    100,
    Math.round((bucket.used / bucket.limit) * 100),
  );
  const reservedPercent = Math.min(
    100 - usedPercent,
    Math.round((bucket.reserved / bucket.limit) * 100),
  );

  return (
    <section
      className="flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-5"
      data-testid={`quota-card-${kind}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {icon}
          </div>
          <div className="min-w-0">
            <Typography.H3>{title}</Typography.H3>
            <p className="mt-0.5 text-xs text-muted">{description}</p>
          </div>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2 py-1 text-2xs font-medium",
            tone.badge,
          )}
        >
          {copy[tone.text]}
        </span>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-3xl font-semibold leading-none text-contrast">
            {bucket.remaining}
            <span className="ml-1 text-base font-normal text-muted">
              {copy.of} {bucket.limit}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted">{copy.remaining}</p>
        </div>
        <div className="text-end text-xs text-muted">
          <p>
            {copy.used}:{" "}
            <span className="font-medium text-contrast">{bucket.used}</span>
          </p>
          <p>
            {copy.reserved}:{" "}
            <span className="font-medium text-contrast">{bucket.reserved}</span>
          </p>
        </div>
      </div>

      <div
        className="relative mt-4 h-2.5 overflow-hidden rounded-full bg-base-secondary"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={bucket.limit}
        aria-valuenow={bucket.used + bucket.reserved}
        aria-label={`${title} ${copy.used}`}
      >
        <div
          className={cn(
            "absolute inset-y-0 start-0 h-full w-(--quota-fill-width) rounded-full transition-all",
            tone.bar,
          )}
          style={{ "--quota-fill-width": `${usedPercent}%` } as CSSProperties}
        />
        {reservedPercent > 0 ? (
          <div
            className="absolute inset-y-0 start-(--quota-reserved-start) h-full w-(--quota-reserved-width) rounded-full bg-feedback-warning/60 transition-all"
            style={
              {
                "--quota-reserved-start": `${usedPercent}%`,
                "--quota-reserved-width": `${reservedPercent}%`,
              } as CSSProperties
            }
          />
        ) : null}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
        <span>
          {copy.used} {bucket.used} {copy.of} {bucket.limit}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" aria-hidden />
          {copy.resetsIn} <span className="font-mono">{resetIn}</span>
        </span>
      </div>
      <p className="mt-1 text-2xs text-muted">
        {copy.resetsAt} {resetAt}
      </p>
    </section>
  );
}

export default function QuotasSettings() {
  const copy = useQuotaCopy();
  const { i18n } = useTranslation("openhands");
  const quota = useQuota();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const resetIn = formatCountdown(quota.periodEndsAt - now);
  const resetAt = formatResetAt(quota.periodEndsAt, i18n?.language ?? "en");
  const exportReport = () => {
    const report = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      period: {
        startedAt: new Date(quota.periodStartedAt).toISOString(),
        endsAt: new Date(quota.periodEndsAt).toISOString(),
      },
      create: quota.create,
      build: quota.build,
      history: quota.history,
    };
    downloadBlob(
      new Blob([JSON.stringify(report, null, 2)], {
        type: "application/json",
      }),
      `openhands-quotas-${new Date().toISOString().slice(0, 10)}.json`,
    );
  };
  const nearLimit = (remaining: number, limit: number) =>
    remaining > 0 && remaining <= Math.max(1, Math.ceil(limit * 0.2));
  const rules = [
    copy.ruleSuccessful,
    copy.ruleSeparate,
    copy.ruleBrowsing,
    copy.ruleRetry,
    copy.ruleStorage,
  ];

  return (
    <div
      data-testid="quotas-settings-screen"
      className="flex max-w-5xl flex-col gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted">{copy.intro}</p>
        <div className="flex flex-wrap gap-2">
          <BrandButton
            testId="quota-refresh"
            type="button"
            variant="secondary"
            isDisabled={!quota.ready}
            onClick={() => void refreshQuota()}
            startContent={<RefreshCw className="size-4" aria-hidden />}
          >
            {copy.refresh}
          </BrandButton>
          <BrandButton
            testId="quota-export-report"
            type="button"
            variant="secondary"
            isDisabled={!quota.ready}
            onClick={exportReport}
            startContent={<Download className="size-4" aria-hidden />}
          >
            {copy.exportReport}
          </BrandButton>
        </div>
      </div>

      {quota.ready && !quota.storageAvailable ? (
        <p
          data-testid="quota-storage-unavailable"
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-feedback-error/30 bg-feedback-error/10 px-4 py-3 text-sm text-feedback-error"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          {copy.quotaUnavailable}
        </p>
      ) : null}

      {!quota.ready ? (
        <p className="text-sm text-muted" role="status">
          {copy.loading}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <QuotaCard
            bucket={quota.create}
            kind="create"
            title={copy.createTitle}
            description={copy.createDescription}
            icon={<Sparkles className="size-5" aria-hidden />}
            resetIn={resetIn}
            resetAt={resetAt}
          />
          <QuotaCard
            bucket={quota.build}
            kind="build"
            title={copy.buildTitle}
            description={copy.buildDescription}
            icon={<Hammer className="size-5" aria-hidden />}
            resetIn={resetIn}
            resetAt={resetAt}
          />
        </div>
      )}

      <p className="flex items-start gap-2 rounded-xl border border-border/70 bg-base-secondary/50 px-4 py-3 text-xs text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{copy.periodHint}</span>
      </p>

      <section className="rounded-2xl border border-border bg-surface p-5">
        <Typography.H3>{copy.rulesTitle}</Typography.H3>
        <ul className="mt-3 flex flex-col gap-2.5">
          {rules.map((rule) => (
            <li
              key={rule}
              className="flex items-start gap-2 text-sm leading-6 text-muted"
            >
              <CircleCheck
                className="mt-1 size-4 shrink-0 text-feedback-success"
                aria-hidden
              />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </section>

      {quota.ready ? (
        <QuotaHistory
          entries={quota.history}
          language={i18n?.language ?? "en"}
        />
      ) : null}

      {quota.ready && nearLimit(quota.create.remaining, quota.create.limit) ? (
        <p className="flex items-center gap-2 text-sm text-feedback-warning">
          <CircleAlert className="size-4" aria-hidden />
          {copy.createNearLimit(quota.create.remaining)}
        </p>
      ) : null}
      {quota.ready && nearLimit(quota.build.remaining, quota.build.limit) ? (
        <p className="flex items-center gap-2 text-sm text-feedback-warning">
          <CircleAlert className="size-4" aria-hidden />
          {copy.buildNearLimit(quota.build.remaining)}
        </p>
      ) : null}
      {quota.ready && quota.create.remaining <= 0 ? (
        <p className="flex items-center gap-2 text-sm text-feedback-warning">
          <CircleAlert className="size-4" aria-hidden />
          {copy.createLimitReached}
        </p>
      ) : null}
      {quota.ready && quota.build.remaining <= 0 ? (
        <p className="flex items-center gap-2 text-sm text-feedback-warning">
          <CircleAlert className="size-4" aria-hidden />
          {copy.buildLimitReached}
        </p>
      ) : null}
    </div>
  );
}
