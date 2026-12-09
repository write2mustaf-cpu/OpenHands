import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  TELEGRAM_CHANNEL_URL,
  WELCOME_SUBSCRIPTION_WAIT_SECONDS,
  WelcomeSubscriptionGate,
} from "#/components/features/welcome/welcome-subscription-gate";
import { ONBOARDING_COMPLETED_STORAGE_KEY } from "#/components/features/onboarding/use-onboarding-completion";

const markCompleted = vi.fn();
const hasCompleted = vi.fn();
const cachedCompleted = vi.fn();
const isNativePlatform = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => isNativePlatform(),
  },
}));

vi.mock("#/services/welcome-subscription-storage", () => ({
  hasCompletedWelcomeSubscription: () => hasCompleted(),
  hasCompletedWelcomeSubscriptionCached: () => cachedCompleted(),
  markWelcomeSubscriptionCompleted: () => markCompleted(),
}));

async function renderGate() {
  render(<WelcomeSubscriptionGate />);
  await act(async () => {
    await Promise.resolve();
  });
}

describe("WelcomeSubscriptionGate", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    markCompleted.mockReset().mockResolvedValue(undefined);
    hasCompleted.mockReset().mockResolvedValue(false);
    cachedCompleted.mockReset().mockReturnValue(false);
    isNativePlatform.mockReset().mockReturnValue(false);
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    window.localStorage.clear();
    document.body.style.overflow = "";
  });

  it("shows the mandatory 50-second gate to a new install with no skip control", async () => {
    await renderGate();

    expect(
      screen.getByTestId("welcome-subscription-dialog"),
    ).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(
      String(WELCOME_SUBSCRIPTION_WAIT_SECONDS),
    );
    expect(
      screen.getByTestId("welcome-subscription-subscribe"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("welcome-subscription-enter"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /skip|close|تخطي|إغلاق/i }),
    ).not.toBeInTheDocument();
  });

  it("keeps the entry button hidden until the countdown reaches zero", async () => {
    await renderGate();

    act(() => {
      vi.advanceTimersByTime(49_000);
    });
    expect(screen.getByRole("timer")).toHaveTextContent("1");
    expect(
      screen.queryByTestId("welcome-subscription-enter"),
    ).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(
      screen.getByTestId("welcome-subscription-enter"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("welcome-subscription-subscribe"),
    ).not.toBeInTheDocument();
  });

  it("opens the real Telegram channel in the native shell and never claims verification", async () => {
    isNativePlatform.mockReturnValue(true);
    let openedHref = "";
    let openedTarget = "";
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function capture(this: HTMLAnchorElement) {
        openedHref = this.href;
        openedTarget = this.target;
      });
    await renderGate();

    fireEvent.click(screen.getByTestId("welcome-subscription-subscribe"));

    expect(openedHref).toBe(TELEGRAM_CHANNEL_URL);
    expect(openedTarget).toBe("_self");
    expect(markCompleted).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("welcome-subscription-enter"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("WELCOME_SUBSCRIPTION$SUBSCRIBED_HINT"),
    ).toBeInTheDocument();
    clickSpy.mockRestore();
  });

  it("marks completion only when the user enters after waiting", async () => {
    await renderGate();

    act(() => {
      vi.advanceTimersByTime(50_000);
    });
    fireEvent.click(screen.getByTestId("welcome-subscription-enter"));

    expect(markCompleted).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId("welcome-subscription-gate"),
    ).not.toBeInTheDocument();
  });

  it("does not show for an install that already completed the gate", async () => {
    cachedCompleted.mockReturnValue(true);
    await renderGate();

    expect(
      screen.queryByTestId("welcome-subscription-gate"),
    ).not.toBeInTheDocument();
  });

  it("can be disabled for demo builds that must open without the gate", async () => {
    render(<WelcomeSubscriptionGate disabled />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(
      screen.queryByTestId("welcome-subscription-gate"),
    ).not.toBeInTheDocument();
  });

  it("does not show to existing users who already finished onboarding", async () => {
    window.localStorage.setItem(ONBOARDING_COMPLETED_STORAGE_KEY, "1");
    await renderGate();

    expect(
      screen.queryByTestId("welcome-subscription-gate"),
    ).not.toBeInTheDocument();
  });

  it("stays open on backdrop clicks and Escape", async () => {
    await renderGate();

    fireEvent.click(screen.getByTestId("welcome-subscription-gate"));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(
      screen.getByTestId("welcome-subscription-dialog"),
    ).toBeInTheDocument();
  });
});
