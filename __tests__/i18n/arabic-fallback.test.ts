import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAgentServerI18n, waitForI18n } from "../../src/i18n";

const requestedUrls: string[] = [];

beforeEach(() => {
  requestedUrls.length = 0;
  window.localStorage.setItem("i18nextLng", "ar");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      const body = JSON.stringify({ TEST$KEY: "مرحبا" });
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("Arabic locale loading", () => {
  it("does not request the English fallback when Arabic is active", async () => {
    const instance = createAgentServerI18n();

    await waitForI18n(instance);

    expect(requestedUrls.some((url) => url.includes("/locales/ar/"))).toBe(
      true,
    );
    expect(requestedUrls.some((url) => url.includes("/locales/en/"))).toBe(
      false,
    );
  });
});
