import { Preferences } from "@capacitor/preferences";
import { beforeEach, describe, expect, it } from "vitest";

import {
  WELCOME_SUBSCRIPTION_COMPLETED_KEY,
  hasCompletedWelcomeSubscription,
  markWelcomeSubscriptionCompleted,
} from "#/services/welcome-subscription-storage";

describe("welcome subscription storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists completion through Capacitor Preferences", async () => {
    expect(await hasCompletedWelcomeSubscription()).toBe(false);

    await markWelcomeSubscriptionCompleted();

    expect(
      await Preferences.get({ key: WELCOME_SUBSCRIPTION_COMPLETED_KEY }),
    ).toEqual({ value: "1" });
    expect(await hasCompletedWelcomeSubscription()).toBe(true);
  });

  it("reads a native completion value into the local mirror", async () => {
    await Preferences.set({
      key: WELCOME_SUBSCRIPTION_COMPLETED_KEY,
      value: "1",
    });

    expect(await hasCompletedWelcomeSubscription()).toBe(true);
    expect(
      window.localStorage.getItem(
        `${WELCOME_SUBSCRIPTION_COMPLETED_KEY}:mirror`,
      ),
    ).toBe("1");
  });
});
