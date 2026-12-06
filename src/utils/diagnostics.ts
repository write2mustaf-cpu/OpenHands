import { APP_VERSION } from "#/constants/app-info";

export interface DiagnosticEntry {
  at: number;
  message: string;
}

const MAX_ENTRIES = 25;
const entries: DiagnosticEntry[] = [];
let installed = false;

function push(message: string): void {
  entries.push({ at: Date.now(), message: message.slice(0, 500) });
  if (entries.length > MAX_ENTRIES)
    entries.splice(0, entries.length - MAX_ENTRIES);
}

/** Records uncaught errors so the report-a-problem flow can attach them. */
export function installDiagnosticsCollector(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (event) => {
    push(`error: ${event.message}`);
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    push(
      `unhandledrejection: ${
        reason instanceof Error ? reason.message : String(reason)
      }`,
    );
  });
}

export function recentDiagnostics(): DiagnosticEntry[] {
  return [...entries];
}

export function buildDiagnosticsReport(): string {
  const lines = [
    `version: ${APP_VERSION}`,
    `url: ${window.location.href}`,
    `language: ${navigator.language}`,
    `platform: ${navigator.userAgent}`,
    `screen: ${window.screen.width}x${window.screen.height}`,
  ];
  const errors = recentDiagnostics();
  if (errors.length > 0) {
    lines.push("", "recent errors:");
    errors.forEach((entry) =>
      lines.push(`- ${new Date(entry.at).toISOString()} ${entry.message}`),
    );
  }
  return lines.join("\n");
}
