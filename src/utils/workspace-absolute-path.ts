import { DEFAULT_WORKING_DIR } from "#/api/agent-server-config";
import { getGitPath } from "#/utils/get-git-path";

export interface WorkspacePathContext {
  selectedRepository?: string | null;
  workingDir?: string | null;
}

/**
 * The absolute root the runtime uses for a conversation workspace. Cloud
 * runtimes reject relative file paths, so every editor read/write goes
 * through this helper instead of guessing.
 */
export function getWorkspaceRoot(context: WorkspacePathContext): string {
  const gitPath = getGitPath(context.selectedRepository, context.workingDir);
  return gitPath.startsWith("/") ? gitPath : `/${gitPath}`;
}

export function toAbsoluteWorkspacePath(
  context: WorkspacePathContext,
  relativePath: string,
): string {
  if (relativePath.startsWith("/")) return relativePath;
  return `${getWorkspaceRoot(context)}/${relativePath}`;
}

export function normalizeWorkspacePath(path: string): string {
  return path.replace(/^\.\//, "").replace(/\/+/g, "/");
}

export function workspaceBasename(path: string): string {
  return path.split("/").filter(Boolean).pop() || path;
}

export function workspaceDirname(path: string): string {
  const normalized = path.replace(/\/+$/, "");
  const index = normalized.lastIndexOf("/");
  return index <= 0 ? "" : normalized.slice(0, index);
}

export function joinWorkspacePath(parent: string, child: string): string {
  const base = parent.replace(/\/+$/, "");
  const relative = child.replace(/^\/+/, "");
  return base ? `${base}/${relative}` : relative;
}

export function getWorkspaceFallbackRoot(): string {
  return DEFAULT_WORKING_DIR;
}
