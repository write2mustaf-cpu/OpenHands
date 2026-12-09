import React from "react";
import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check } from "lucide-react";

import { I18nKey } from "#/i18n/declaration";
import { ONBOARDING_COMPLETED_STORAGE_KEY } from "#/components/features/onboarding/use-onboarding-completion";
import { acquireWelcomeSubscriptionGate } from "#/stores/welcome-subscription-gate-store";
import {
  hasCompletedWelcomeSubscription,
  hasCompletedWelcomeSubscriptionCached,
  markWelcomeSubscriptionCompleted,
} from "#/services/welcome-subscription-storage";
import TelegramLogo from "#/icons/telegram-logo.svg?react";

export const TELEGRAM_CHANNEL_URL = "https://t.me/SourceForging";
export const WELCOME_SUBSCRIPTION_WAIT_SECONDS = 50;

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function isFirstRunUser(): boolean {
  if (typeof window === "undefined") return false;
  try {
    // Existing installs already finished onboarding. Only a fresh install has
    // no completion marker, so they are the only users who see this gate.
    return (
      window.localStorage.getItem(ONBOARDING_COMPLETED_STORAGE_KEY) === null
    );
  } catch {
    return false;
  }
}

function openTelegramChannel(): void {
  // In the Capacitor shell `_self` triggers shouldOverrideUrlLoading, which
  // hands t.me to Android: Telegram when installed, the browser otherwise.
  // On the web the same link opens in a new tab. The URL is never replaced.
  const anchor = document.createElement("a");
  anchor.href = TELEGRAM_CHANNEL_URL;
  anchor.target = Capacitor.isNativePlatform() ? "_self" : "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function WelcomeSubscriptionGateDialog() {
  const { t } = useTranslation("openhands");
  const [isVisible, setIsVisible] = React.useState(false);
  const [remaining, setRemaining] = React.useState(
    WELCOME_SUBSCRIPTION_WAIT_SECONDS,
  );
  const [didOpenTelegram, setDidOpenTelegram] = React.useState(false);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const subscribeRef = React.useRef<HTMLButtonElement>(null);
  const enterRef = React.useRef<HTMLButtonElement>(null);

  const isCounting = remaining > 0;
  const progress = remaining / WELCOME_SUBSCRIPTION_WAIT_SECONDS;
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);

  React.useEffect(() => {
    let cancelled = false;
    if (!isFirstRunUser() || hasCompletedWelcomeSubscriptionCached()) {
      return undefined;
    }

    setIsVisible(true);
    void hasCompletedWelcomeSubscription().then((completed) => {
      if (!cancelled && completed) setIsVisible(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // One gate instance only, and the native back handler checks this count.
  React.useLayoutEffect(() => {
    if (!isVisible) return undefined;
    return acquireWelcomeSubscriptionGate();
  }, [isVisible]);

  React.useEffect(() => {
    if (!isVisible) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isVisible]);

  // Keep browser history from dismissing the mandatory gate.
  React.useEffect(() => {
    if (!isVisible) return undefined;

    const guardState = {
      ...(window.history.state ?? {}),
      welcomeSubscriptionGate: true,
    };
    window.history.pushState(guardState, "");
    const handlePopState = () => window.history.pushState(guardState, "");
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isVisible]);

  React.useEffect(() => {
    if (!isVisible) return undefined;

    const endsAt = Date.now() + WELCOME_SUBSCRIPTION_WAIT_SECONDS * 1000;
    let intervalId = 0;
    const tick = () => {
      const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setRemaining(next);
      if (next === 0) window.clearInterval(intervalId);
    };
    tick();
    intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [isVisible]);

  React.useEffect(() => {
    if (!isVisible) return;
    (isCounting ? subscribeRef : enterRef).current?.focus();
  }, [isCounting, isVisible]);

  React.useEffect(() => {
    if (!isVisible) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isVisible]);

  if (!isVisible) return null;

  const handleSubscribe = () => {
    setDidOpenTelegram(true);
    openTelegramChannel();
  };

  const handleEnter = () => {
    void markWelcomeSubscriptionCompleted();
    setIsVisible(false);
  };

  return (
    <div
      data-testid="welcome-subscription-gate"
      className="fixed inset-0 z-[1000] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/45 px-4 py-6 backdrop-blur-xl"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-subscription-title"
        aria-describedby="welcome-subscription-description"
        data-testid="welcome-subscription-dialog"
        className="relative w-full max-w-md overflow-hidden rounded-[2rem] border border-white/50 bg-surface/85 p-6 text-center shadow-[0_32px_100px_-32px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:p-8 dark:border-white/10"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 start-1/2 size-56 -translate-x-1/2 rounded-full bg-accent/20 blur-3xl rtl:translate-x-1/2"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent dark:via-white/20"
        />

        <div className="relative mx-auto flex size-16 items-center justify-center rounded-2xl bg-info text-white shadow-lg shadow-info/30">
          <TelegramLogo className="size-9" aria-hidden />
        </div>

        <h2
          id="welcome-subscription-title"
          className="relative mt-5 text-balance text-xl font-semibold leading-8 text-content sm:text-2xl"
        >
          {t(I18nKey.WELCOME_SUBSCRIPTION$TITLE)}
        </h2>
        <p
          id="welcome-subscription-description"
          className="relative mt-2 text-sm leading-6 text-text-secondary"
        >
          {t(I18nKey.WELCOME_SUBSCRIPTION$DESCRIPTION)}
        </p>

        <div className="relative mt-6 flex flex-col items-center gap-2">
          <div className="relative size-28">
            <svg
              aria-hidden
              viewBox="0 0 120 120"
              className="size-28 -rotate-90"
            >
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="6"
                className="stroke-border/70"
              />
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
                className={
                  isCounting ? "stroke-accent" : "stroke-status-success"
                }
                style={{ transition: "stroke-dashoffset 1000ms linear" }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              {isCounting ? (
                <span
                  role="timer"
                  aria-live="off"
                  aria-label={`${t(
                    I18nKey.WELCOME_SUBSCRIPTION$REMAINING,
                  )}: ${remaining}`}
                  className="text-3xl font-semibold tabular-nums text-content"
                >
                  {remaining}
                </span>
              ) : (
                <Check className="size-9 text-status-success" aria-hidden />
              )}
              <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-text-tertiary">
                {isCounting
                  ? t(I18nKey.WELCOME_SUBSCRIPTION$REMAINING)
                  : t(I18nKey.WELCOME_SUBSCRIPTION$ENTER)}
              </span>
            </div>
          </div>

          <p className="min-h-5 text-center text-xs leading-5 text-text-tertiary">
            {didOpenTelegram
              ? t(I18nKey.WELCOME_SUBSCRIPTION$SUBSCRIBED_HINT)
              : t(I18nKey.WELCOME_SUBSCRIPTION$WAIT_HINT)}
          </p>
        </div>

        {isCounting ? (
          <button
            ref={subscribeRef}
            type="button"
            onClick={handleSubscribe}
            data-testid="welcome-subscription-subscribe"
            className="relative mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-info px-4 text-sm font-semibold text-white shadow-lg shadow-info/25 transition-all hover:bg-info/90 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.99] motion-reduce:transition-none"
          >
            <TelegramLogo className="size-5" aria-hidden />
            {t(I18nKey.WELCOME_SUBSCRIPTION$SUBSCRIBE)}
          </button>
        ) : (
          <button
            ref={enterRef}
            type="button"
            onClick={handleEnter}
            data-testid="welcome-subscription-enter"
            className="relative mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-sm font-semibold text-white shadow-lg shadow-accent/25 transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.99] motion-reduce:transition-none"
          >
            {t(I18nKey.WELCOME_SUBSCRIPTION$ENTER)}
            <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

export function WelcomeSubscriptionGate({
  disabled = false,
}: {
  disabled?: boolean;
} = {}) {
  const [isMounted, setIsMounted] = React.useState(false);

  React.useEffect(() => {
    setIsMounted(true);
  }, []);

  if (disabled || !isMounted) return null;
  return <WelcomeSubscriptionGateDialog />;
}
