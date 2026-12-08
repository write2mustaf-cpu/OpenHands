export type WorkspaceAiMode =
  "file" | "selection" | "files" | "project" | "explain" | "review";

export interface WorkspaceAiPromptInput {
  mode: WorkspaceAiMode;
  instruction: string;
  path?: string | null;
  selection?: { text: string; startLine: number; endLine: number } | null;
  paths?: string[];
  workspacePaths?: string[];
  workingDir?: string | null;
}

const REVIEW_RULES = `Review rules:
- Do not edit any files. This is an analysis-only task.
- Ground every finding in the code you actually read. Cite file paths and line numbers; never invent behavior, APIs, or test results.
- Rank findings by severity and separate confirmed issues from suspicions or open questions.
- Check correctness, security, performance, accessibility, RTL behavior, maintainability, and missing test coverage.
- If no material issue exists, say so explicitly and explain what you verified.`;

const QUALITY_RULES = `Execution rules:
- Read the relevant files before you claim or change anything. Never invent file paths, APIs, symbols, command output, or test results.
- Work in stages: inspect the current code, form a short plan, implement the smallest coherent change, verify it, then summarize.
- Preserve the existing design, visual identity, layout, RTL behavior, accessibility, and public APIs unless the request explicitly changes them.
- Prefer real edits through your file tools over pasting replacement code into chat.
- After editing, run the most relevant typecheck, tests, and build. Report the exact commands and their results.
- If a requirement is ambiguous, needs a destructive action, or requires a file outside the allowed scope, stop and ask before proceeding.
- Never print secrets, tokens, or credentials.`;

const workspaceLine = (workingDir?: string | null) =>
  workingDir ? `Workspace: \`${workingDir}\`` : "";

const fileList = (paths: string[]) =>
  paths.length > 0
    ? `Files in scope:\n${paths.map((item) => `- \`${item}\``).join("\n")}`
    : "";

const MAX_CONTEXT_PATHS = 200;

const workspaceFileList = (paths: string[] = []) => {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return "";
  const listed = unique.slice(0, MAX_CONTEXT_PATHS);
  const suffix =
    unique.length > MAX_CONTEXT_PATHS
      ? `\n- …and ${unique.length - MAX_CONTEXT_PATHS} more; inspect the workspace for the rest.`
      : "";
  return `Workspace files (${unique.length} total):\n${listed
    .map((item) => `- \`${item}\``)
    .join("\n")}${suffix}`;
};

const joinSections = (sections: Array<string | false | null | undefined>) =>
  sections
    .filter((section): section is string => Boolean(section))
    .join("\n\n");

export function buildWorkspaceAiPrompt({
  mode,
  instruction,
  path,
  selection,
  paths = [],
  workspacePaths = [],
  workingDir,
}: WorkspaceAiPromptInput): string {
  const request = instruction.trim();
  const requestBlock = request ? `Request:\n${request}` : "";
  const workspace = workspaceLine(workingDir);

  if (mode === "explain") {
    const target = path ? `the file \`${path}\`` : "the selected code";
    const snippet = selection
      ? `Selected code (lines ${selection.startLine}-${selection.endLine}):\n\`\`\`\n${selection.text}\n\`\`\``
      : "";

    return joinSections([
      `Review ${target} in the current workspace. This is an analysis task: do not edit any files.`,
      workspace,
      snippet,
      `Cover its purpose, how it fits into the project, important control and data flow, risks, and concrete improvement opportunities. Cite file paths and line numbers when you refer to code. If the available evidence is incomplete, say so instead of guessing.`,
      QUALITY_RULES,
      request ? `Focus:\n${request}` : "",
    ]);
  }

  if (mode === "review") {
    const target = path ? `the file \`${path}\`` : "the current workspace";
    return joinSections([
      `Review ${target}. This is an analysis task: do not edit any files.`,
      workspace,
      fileList(paths),
      workspaceFileList(workspacePaths),
      REVIEW_RULES,
      request ? `Focus:\n${request}` : "",
    ]);
  }

  if (mode === "project") {
    return joinSections([
      `Work on the whole project${workingDir ? ` in \`${workingDir}\`` : " in the active workspace"}.`,
      workspace,
      fileList(paths),
      workspaceFileList(workspacePaths),
      QUALITY_RULES,
      `Start by mapping the repository structure, package scripts, and existing conventions. Then make real, incremental edits: fix bugs, improve clarity and performance, strengthen the UI/UX, add the requested functionality, and reorganize structure only where it materially helps. Keep the project buildable and preserve existing behavior outside the requested change.`,
      `Before finishing, review your own diff for regressions, run the relevant checks, and summarize every changed file with the evidence you gathered.`,
      requestBlock,
    ]);
  }

  if (mode === "files") {
    return joinSections([
      `You are editing a specific set of files in the active workspace.`,
      workspace,
      fileList(paths),
      QUALITY_RULES,
      `Only modify the files listed above. If the request requires touching any other file, stop and ask the user for permission before editing it. Read every listed file before changing it. Make the changes directly with your file-editing tools; do not paste a full replacement into chat. Keep the project buildable and summarize every file you changed.`,
      requestBlock,
    ]);
  }

  if (mode === "selection" && path && selection) {
    return joinSections([
      `You are editing a selected region of the file \`${path}\` (lines ${selection.startLine}-${selection.endLine}).`,
      workspace,
      QUALITY_RULES,
      `Change only the selected region. Small surrounding edits are allowed only when required for the selected code to compile or remain coherent. Do not modify any other file. If another file must change, stop and ask for permission first. Make the change directly with your file-editing tools; do not paste a full replacement into chat. Summarize what changed and how you verified it.`,
      `Selected code:\n\`\`\`\n${selection.text}\n\`\`\``,
      requestBlock,
    ]);
  }

  return joinSections([
    `You are editing exactly one file in the active workspace: \`${path ?? "the selected file"}\`.`,
    workspace,
    QUALITY_RULES,
    `Only modify this file. Read it before editing. If the request requires changing another file, stop and ask the user for permission before touching it. Make the change directly with your file-editing tools; do not paste a full replacement into chat. Keep the file coherent and summarize what changed and how you verified it.`,
    requestBlock,
  ]);
}
