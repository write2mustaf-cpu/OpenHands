import { getWorkspaceRoot } from "#/utils/workspace-absolute-path";

export const PREVIEW_BASE_PATH = "/preview";

function isAbsoluteProjectPath(value: string): boolean {
  return value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value);
}

/**
 * `selected_workspace` can be a repository name or a relative path. Resolve it
 * the same way the workspace file APIs do so the preview service receives the
 * absolute runtime path.
 */
export function resolvePreviewProjectDir({
  workingDir,
  selectedWorkspace,
  selectedRepository,
}: {
  workingDir?: string | null;
  selectedWorkspace?: string | null;
  selectedRepository?: string | null;
}): string | null {
  const candidate = workingDir?.trim() || selectedWorkspace?.trim();
  if (!candidate) {
    return selectedRepository ? getWorkspaceRoot({ selectedRepository }) : null;
  }
  if (isAbsoluteProjectPath(candidate)) return candidate;
  return getWorkspaceRoot({
    workingDir: candidate,
    selectedRepository,
  });
}

export function getPreviewServiceUrl(): string {
  const configured = import.meta.env.VITE_PREVIEW_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return PREVIEW_BASE_PATH;
}

export function previewApiUrl(path: string): string {
  const base = getPreviewServiceUrl();
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function previewSessionPath(
  conversationId: string,
  suffix = "",
): string {
  return `/sessions/${encodeURIComponent(conversationId)}${suffix}`;
}

export function previewStreamUrl(conversationId: string): string {
  const base = getPreviewServiceUrl();
  if (/^https?:\/\//i.test(base)) {
    const url = new URL(
      `${base}${previewSessionPath(conversationId, "/stream")}`,
    );
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.toString();
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${base}${previewSessionPath(
    conversationId,
    "/stream",
  )}`;
}

/**
 * Gives the agent the same live preview the user sees. The session id is the
 * conversation id, so no extra handshake or state transfer is needed.
 */
export function buildPreviewAgentContext({
  conversationId,
  projectDir,
  serviceUrl = getPreviewServiceUrl(),
}: {
  conversationId: string;
  projectDir?: string | null;
  serviceUrl?: string;
}): string {
  const session = `${serviceUrl}${previewSessionPath(conversationId)}`;
  return [
    "<PREVIEW>",
    "This conversation has a live application preview. Use it to test the app you build instead of guessing from source alone.",
    ...(projectDir
      ? [
          `Start: POST ${serviceUrl}/sessions with ${JSON.stringify({
            conversationId,
            projectDir,
          })}`,
        ]
      : []),
    `State: GET ${session}`,
    `Screenshot: GET ${session}/screenshot`,
    `Reload: POST ${session}/reload`,
    `Restart: POST ${session}/restart`,
    `Input: POST ${session}/input with {"event":{"type":"click","x":120,"y":240}}`,
    "Supported input events: click, doubleClick, move, dragStart, dragMove, dragEnd, scroll, type, key.",
    "Use curl for these calls. If the preview endpoint is not reachable, continue the task and do not block on it.",
    "</PREVIEW>",
  ].join("\n");
}
