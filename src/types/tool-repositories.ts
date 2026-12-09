import type { Provider } from "#/types/settings";

export type ToolRepositoryRefType = "branch" | "tag" | "commit";

export type ToolRepositoryValidation = "idle" | "checking" | "ready" | "error";

export type ToolRepositoryErrorCode =
  | "invalid_url"
  | "unsupported_host"
  | "not_found"
  | "private"
  | "no_access"
  | "branch_not_found"
  | "duplicate"
  | "network"
  | "clone_failed"
  | "index_failed";

export interface ToolRepositoryIndexTool {
  name: string;
  path: string;
  kind: "module" | "file" | "function";
  description?: string;
}

export interface ToolRepositoryIndex {
  files: string[];
  modules: string[];
  functions: string[];
  dependencies: string[];
  readme: string;
  usage: string;
  license: string;
  tools: ToolRepositoryIndexTool[];
}

export type ToolRepositorySetupStatus =
  "idle" | "pending" | "cloning" | "indexing" | "ready" | "error";

export interface ToolRepositorySpec {
  id: string;
  /** Normalized clone URL (https://… or git@…). */
  url: string;
  /** owner/repo, or org/project/repo for Azure DevOps. */
  fullName: string;
  provider: Provider | null;
  /** Branch, tag, or commit. Empty means the repository default branch. */
  ref: string;
  refType: ToolRepositoryRefType;
  /** Stable absolute path outside the project workspace. */
  localPath: string;
  validation: ToolRepositoryValidation;
  validationError?: ToolRepositoryErrorCode;
  validationDetail?: string;
  /** Whether a shallow clone warned about size. */
  large?: boolean;
  setupStatus: ToolRepositorySetupStatus;
  setupError?: string;
  index?: ToolRepositoryIndex;
}

export interface ProjectRepositorySelection {
  fullName: string;
  branch: string;
  provider: Provider | null;
  gitProviderId?: number | null;
}
