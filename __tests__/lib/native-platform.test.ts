import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { addListener, exitApp } = vi.hoisted(() => ({
  addListener: vi.fn(),
  exitApp: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
}));

vi.mock("@capacitor/app", () => ({
  App: {
    addListener: (...args: unknown[]) => addListener(...args),
    exitApp: (...args: unknown[]) => exitApp(...args),
  },
}));

import { initializeNativePlatform } from "#/lib/native-platform";
import { acquireWelcomeSubscriptionGate } from "#/stores/welcome-subscription-gate-store";

type BackListener = (event: { canGoBack: boolean }) => void;

describe("native Android back handling", () => {
  let releaseGate: (() => void) | undefined;
  let historyBack: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    addListener.mockReset().mockResolvedValue(undefined);
    exitApp.mockReset().mockResolvedValue(undefined);
    historyBack = vi.spyOn(window.history, "back").mockImplementation(() => {});
    await initializeNativePlatform();
  });

  afterEach(() => {
    releaseGate?.();
    releaseGate = undefined;
    historyBack.mockRestore();
  });

  it("swallows back while the mandatory welcome gate is open", () => {
    const listener = addListener.mock.calls[0][1] as BackListener;
    releaseGate = acquireWelcomeSubscriptionGate();

    listener({ canGoBack: true });
    listener({ canGoBack: false });

    expect(historyBack).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
  });

  it("restores normal history and exit behavior after the gate closes", () => {
    const listener = addListener.mock.calls[0][1] as BackListener;
    releaseGate = acquireWelcomeSubscriptionGate();
    releaseGate();
    releaseGate = undefined;

    listener({ canGoBack: true });
    listener({ canGoBack: false });

    expect(historyBack).toHaveBeenCalledTimes(1);
    expect(exitApp).toHaveBeenCalledTimes(1);
  });
});
