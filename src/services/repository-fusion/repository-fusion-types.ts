export type FusionStage =
  | "idle"
  | "cloning-base"
  | "cloning-source"
  | "analyzing"
  | "ready"
  | "previewing"
  | "applying"
  | "verifying"
  | "done"
  | "error";

export interface FusionProgress {
  stage: FusionStage;
  message: string;
  at: number;
}

export interface FusionRepoSummary {
  name: string;
  branch: string;
  commit: string;
  fileCount: number;
  totalBytes: number;
  languages: Record<string, number>;
  packageName: string | null;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

export interface FusionSymbol {
  name: string;
  kind: string;
  file: string;
}

export interface FusionFeature {
  id: string;
  name: string;
  path: string;
  kind: "directory" | "file" | "group";
  description: string;
  files: string[];
  extraFiles: string[];
  fileCount: number;
  sizeBytes: number;
  languages: string[];
  symbols: FusionSymbol[];
  internalImports: string[];
  externalDependencies: Record<string, string>;
  conflictFiles: string[];
  symbolConflicts: string[];
  sharedWithBase: boolean;
}

export interface FusionAnalysis {
  version: 1;
  generatedAt: string;
  session: string;
  workingDir: string;
  baseDir: string;
  sourceDir: string;
  base: FusionRepoSummary;
  source: FusionRepoSummary;
  features: FusionFeature[];
  sharedFeatures: string[];
  conflicts: {
    files: string[];
    symbols: string[];
    dependencies: Array<{
      name: string;
      base: string;
      source: string;
    }>;
  };
}

export interface FusionApplyOptions {
  overwriteExisting: boolean;
  /** Files that may be replaced even when overwriteExisting is false. */
  overwriteFiles?: string[];
  mergeDependencies: boolean;
  overwriteDependencyVersions: boolean;
  verifyBuild: boolean;
}

export interface FusionApplyResult {
  applied: string[];
  skipped: string[];
  backups: string[];
  /** Relative file path -> backup path created before overwriting it. */
  backupFiles: Record<string, string>;
  dependenciesAdded: Record<string, string>;
  dependencyConflicts: Array<{
    name: string;
    base: string;
    source: string;
  }>;
  verification: {
    install: FusionCommandSummary | null;
    build: FusionCommandSummary | null;
  };
  status: string;
  diffStat: string;
}

export interface FusionCommandSummary {
  command: string;
  exitCode: number;
  output: string;
}

export interface FusionPreview {
  text: string;
  files: Array<{ path: string; status: "new" | "modified" | "unchanged" }>;
}

export interface FusionGitState {
  branch: string;
  status: string;
  remotes: string;
  lastCommit: string;
  history: string;
  branches: string;
  aheadBehind: string;
  diff: string;
  conflictFiles: string[];
}

export interface FusionRunCommand {
  (
    command: string,
    cwd: string,
    timeout: number,
  ): Promise<{
    exit_code: number;
    stdout: string;
    stderr: string;
  }>;
}
