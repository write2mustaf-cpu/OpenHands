import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import TelegramService, { TelegramServiceError } from "./telegram-service.api";

vi.mock("#/api/agent-server-config", () => ({
  getAgentServerBaseUrl: () => "http://localhost:8000",
  getAgentServerHeaders: () => ({ "X-Session-API-Key": "test-key" }),
}));

const state = {
  configured: true,
  connection: "connected",
  config: { hasToken: true },
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("TelegramService", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads state through the ingress with the session key", async () => {
    // Arrange
    vi.mocked(fetch).mockResolvedValue(jsonResponse(state));

    // Act
    const result = await TelegramService.getState();

    // Assert
    expect(result).toEqual(state);
    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:8000/api/telegram/state",
      expect.objectContaining({
        headers: expect.objectContaining({ "X-Session-API-Key": "test-key" }),
      }),
    );
  });

  it("sends a token without putting it in the URL", async () => {
    // Arrange
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ ok: true, bot: { username: "canvas_bot" } }),
    );
    const token = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi";

    // Act
    await TelegramService.saveToken(token);

    // Assert
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).not.toContain(token);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      token,
      connect: true,
    });
  });

  it("surfaces the sidecar error code and message", async () => {
    // Arrange
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "invalid_token_format",
            message: "That does not look like a Telegram bot token",
          },
        },
        400,
      ),
    );

    // Act
    const error = await TelegramService.saveToken("bad").catch(
      (cause: unknown) => cause,
    );

    // Assert
    expect(error).toBeInstanceOf(TelegramServiceError);
    expect(error).toMatchObject({
      name: "TelegramServiceError",
      status: 400,
      code: "invalid_token_format",
      message: "That does not look like a Telegram bot token",
    });
  });

  it("normalizes a timeout into a friendly error code", async () => {
    // Arrange
    vi.mocked(fetch).mockRejectedValue(
      Object.assign(new Error("The operation timed out"), {
        name: "TimeoutError",
      }),
    );

    // Act
    const error = await TelegramService.getState().catch(
      (cause: unknown) => cause,
    );

    // Assert
    expect(error).toBeInstanceOf(TelegramServiceError);
    expect(error).toMatchObject({ code: "timeout", status: 0 });
  });

  it("builds the one-time SSE URL with an encoded ticket", () => {
    // Act
    const url = TelegramService.getStreamUrl("a+b/c=");

    // Assert
    expect(url).toBe(
      "http://localhost:8000/api/telegram/events?ticket=a%2Bb%2Fc%3D",
    );
  });
});
