import { describe, expect, it } from "vitest";
import {
  messageEventText,
  splitTelegramText,
  toTelegramHtml,
} from "./telegram-mobile-format";

describe("telegram-mobile-format", () => {
  it("escapes HTML and renders the code the agent emits", () => {
    const html = toTelegramHtml(
      "**Done**\n\n```ts\nconst x = a < b;\n```\nUse `npm test`.",
    );

    expect(html).toContain("<b>Done</b>");
    expect(html).toContain(
      '<pre><code class="language-ts">const x = a &lt; b;</code></pre>',
    );
    expect(html).toContain("<code>npm test</code>");
  });

  it("keeps links clickable", () => {
    expect(toTelegramHtml("See [the docs](https://example.com/a?b=1).")).toBe(
      'See <a href="https://example.com/a?b=1">the docs</a>.',
    );
  });

  it("splits long replies without losing text", () => {
    const text = `${"a".repeat(3_000)}\n${"b".repeat(3_000)}`;
    const chunks = splitTelegramText(text);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toContain("a".repeat(3_000));
    expect(chunks.every((chunk) => chunk.length <= 3_800)).toBe(true);
  });

  it("extracts only text blocks from a message event", () => {
    expect(
      messageEventText({
        llm_message: {
          role: "assistant",
          content: [
            { type: "text", text: "First" },
            { type: "image", image_urls: ["data:image/png;base64,x"] },
            { type: "text", text: "Second" },
          ],
        },
      } as never),
    ).toBe("First\nSecond");
  });
});
