import type { MessageEvent } from "#/types/agent-server/core";

const MAX_TELEGRAM_MESSAGE = 3_800;

export function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Telegram accepts a small HTML subset, not Markdown. Convert the parts the
 * agent emits most often (fenced/inline code, bold, headings) and leave the
 * rest as escaped text so an unbalanced `*` cannot make Telegram reject a
 * whole reply.
 */
export function toTelegramHtml(markdown: string): string {
  let html = escapeTelegramHtml(markdown);
  html = html.replace(
    /```([\w+-]*)\n?([\s\S]*?)```/g,
    (_match, language: string, code: string) => {
      const cleaned = code.replace(/^\n/, "").replace(/\n$/, "");
      const lang = language
        ? ` class="language-${escapeTelegramHtml(language)}"`
        : "";
      return `<pre><code${lang}>${cleaned}</code></pre>`;
    },
  );
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(
    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2">$1</a>',
  );
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  html = html.replace(/^#{1,6}\s+(.+)$/gm, "<b>$1</b>");
  return html;
}

export function splitTelegramText(text: string): string[] {
  const normalized = text.trim();
  if (!normalized) return [];
  if (normalized.length <= MAX_TELEGRAM_MESSAGE) return [normalized];

  const chunks: string[] = [];
  let remaining = normalized;
  while (remaining.length > MAX_TELEGRAM_MESSAGE) {
    let splitAt = remaining.lastIndexOf("\n", MAX_TELEGRAM_MESSAGE);
    if (splitAt < MAX_TELEGRAM_MESSAGE * 0.5) {
      splitAt = remaining.lastIndexOf(" ", MAX_TELEGRAM_MESSAGE);
    }
    if (splitAt <= 0) splitAt = MAX_TELEGRAM_MESSAGE;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

/** Text body of an agent/user MessageEvent, ignoring image and tool blocks. */
export function messageEventText(event: MessageEvent): string {
  const content = event.llm_message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (part): part is { type: "text"; text: string } =>
        !!part &&
        typeof part === "object" &&
        "type" in part &&
        part.type === "text" &&
        "text" in part &&
        typeof part.text === "string",
    )
    .map((part) => part.text)
    .join("\n");
}
