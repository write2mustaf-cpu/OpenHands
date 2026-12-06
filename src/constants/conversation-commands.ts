/**
 * Client tool the agent calls to run a command from the conversation ⋮ menu
 * without the user clicking it. The tool name and generated action kind follow
 * the same `ClientAction_<tool-name>` convention as the other Canvas client
 * tools.
 */
export const CONVERSATION_COMMAND_TOOL_NAME = "conversation_command";
export const CONVERSATION_COMMAND_ACTION_KIND =
  `ClientAction_${CONVERSATION_COMMAND_TOOL_NAME}` as const;

/** Prefix of the user message that carries a command's outcome back to the
 * agent; hidden from the transcript. */
export const CONVERSATION_COMMAND_RESULT_PREFIX = "[conversation-command] ";

export type ConversationCommandGroupId =
  "repository" | "files" | "apps" | "build" | "ai" | "tools" | "settings";

/**
 * `read` tools never change durable state, `write` tools change it and are
 * logged with an undo when one exists, and `destructive` tools remove or
 * irreversibly rewrite state so the agent may not run them unattended.
 */
export type ConversationCommandPermission = "read" | "write" | "destructive";

export interface ConversationCommandArgument {
  type: "string" | "number" | "boolean";
  description: string;
}

export interface ConversationCommandDefinition {
  group: ConversationCommandGroupId;
  permission: ConversationCommandPermission;
  /** User-gesture commands (file pickers, dictation) stay click-only. */
  agentInvocable: boolean;
  /** Extra search words, including Arabic synonyms, not shown to the user. */
  keywords: string[];
  /** One line the agent reads in the tool schema. */
  description: string;
  args?: Record<string, ConversationCommandArgument>;
}

export const CONVERSATION_COMMAND_IDS = [
  "open-project",
  "repository-fusion",
  "attach-files",
  "project-file",
  "workspace-files",
  "build-project",
  "fix-errors",
  "run-tests",
  "review-code",
  "agent-tools",
  "plugins",
  "skills",
  "hooks",
  "terminal",
  "browser",
  "context-usage",
  "compact-context",
  "code-mode",
  "plan-mode",
  "settings-commands",
  "toggle-theme",
  "undo-last-change",
  "support-links",
  "upload-app",
  "my-apps",
  "dictation",
] as const;

export type ConversationCommandId = (typeof CONVERSATION_COMMAND_IDS)[number];

const PROMPT_ARGS = {
  instructions: {
    type: "string" as const,
    description:
      "Optional extra focus for this run, appended to the task the command sends.",
  },
};

/**
 * Single source of truth for the ⋮ menu and the agent's `conversation_command`
 * tool: the menu reads the group, keywords and search metadata, and the tool
 * schema is generated from the same entries.
 */
export const CONVERSATION_COMMAND_DEFINITIONS: Record<
  ConversationCommandId,
  ConversationCommandDefinition
> = {
  "open-project": {
    group: "repository",
    permission: "read",
    agentInvocable: true,
    keywords: [
      "repositories",
      "projects",
      "workspace",
      "board",
      "مشاريع",
      "مستودعات",
    ],
    description:
      "Open the projects board, or one project when `project_id` is given.",
    args: {
      project_id: {
        type: "string",
        description: "Project to open; defaults to the current one.",
      },
    },
  },
  "repository-fusion": {
    group: "repository",
    permission: "read",
    agentInvocable: true,
    keywords: ["merge", "fusion", "compare", "repositories", "import", "دمج"],
    description: "Open Repository Fusion to compare or merge repositories.",
  },
  "attach-files": {
    group: "files",
    permission: "read",
    agentInvocable: false,
    keywords: ["upload", "image", "attachment", "إرفاق", "ملفات"],
    description: "Open the attachment picker (user gesture only).",
  },
  "project-file": {
    group: "files",
    permission: "read",
    agentInvocable: false,
    keywords: ["project", "attach", "مشروع"],
    description: "Attach a project file (user gesture only).",
  },
  "workspace-files": {
    group: "files",
    permission: "read",
    agentInvocable: true,
    keywords: ["explorer", "tree", "open", "files", "ملفات", "مستكشف"],
    description: "Open the workspace Files tab.",
  },
  "build-project": {
    group: "build",
    permission: "read",
    agentInvocable: true,
    keywords: ["compile", "bundle", "make", "بناء", "تجميع"],
    description: "Ask the agent to build the project and fix build errors.",
    args: PROMPT_ARGS,
  },
  "fix-errors": {
    group: "build",
    permission: "read",
    agentInvocable: true,
    keywords: ["errors", "warnings", "debug", "أخطاء", "إصلاح"],
    description: "Ask the agent to find and fix the current errors.",
    args: PROMPT_ARGS,
  },
  "run-tests": {
    group: "build",
    permission: "read",
    agentInvocable: true,
    keywords: ["test", "spec", "verify", "اختبار"],
    description: "Ask the agent to run the test suite and fix failures.",
    args: PROMPT_ARGS,
  },
  "review-code": {
    group: "build",
    permission: "read",
    agentInvocable: true,
    keywords: ["review", "audit", "security", "quality", "مراجعة"],
    description: "Ask the agent to review the current changes.",
    args: PROMPT_ARGS,
  },
  "agent-tools": {
    group: "tools",
    permission: "read",
    agentInvocable: true,
    keywords: ["system", "prompt", "metadata", "أدوات"],
    description: "Open the agent tools/system-message dialog.",
  },
  plugins: {
    group: "tools",
    permission: "read",
    agentInvocable: true,
    keywords: ["plugins", "extensions", "إضافات"],
    description: "Open the plugins dialog.",
  },
  skills: {
    group: "tools",
    permission: "read",
    agentInvocable: true,
    keywords: ["skills", "catalog", "مهارات"],
    description: "Open the skills catalog.",
  },
  hooks: {
    group: "tools",
    permission: "read",
    agentInvocable: true,
    keywords: ["hooks", "automation", "خطافات"],
    description: "Open the hooks dialog.",
  },
  terminal: {
    group: "tools",
    permission: "read",
    agentInvocable: true,
    keywords: ["shell", "console", "command", "طرفية"],
    description: "Open the Terminal tab.",
  },
  browser: {
    group: "tools",
    permission: "read",
    agentInvocable: true,
    keywords: ["web", "preview", "متصفح"],
    description: "Open the Browser tab.",
  },
  "context-usage": {
    group: "tools",
    permission: "read",
    agentInvocable: true,
    keywords: ["tokens", "usage", "compact", "سياق"],
    description: "Open the context usage panel.",
  },
  "compact-context": {
    group: "tools",
    permission: "destructive",
    agentInvocable: true,
    keywords: ["tokens", "summarize", "compress", "ضغط", "تلخيص"],
    description:
      "Compact the conversation context. Irreversible: only the user may trigger it.",
  },
  "code-mode": {
    group: "ai",
    permission: "write",
    agentInvocable: true,
    keywords: ["agent", "mode", "code", "برمجة"],
    description: "Switch the conversation to code mode.",
  },
  "plan-mode": {
    group: "ai",
    permission: "write",
    agentInvocable: true,
    keywords: ["agent", "mode", "plan", "تخطيط"],
    description: "Switch the conversation to plan mode.",
  },
  "settings-commands": {
    group: "settings",
    permission: "read",
    agentInvocable: false,
    keywords: ["/settings", "command", "engine", "إعدادات", "أوامر"],
    description: "Insert the `/settings` prompt prefix (user gesture only).",
  },
  "my-apps": {
    group: "tools",
    permission: "read",
    agentInvocable: false,
    keywords: ["apps", "uploaded", "my apps", "تطبيقاتي", "المرفوعة"],
    description:
      "Open the apps you uploaded, with their details, file list, copies and deletion.",
  },
  "upload-app": {
    group: "tools",
    permission: "read",
    agentInvocable: false,
    keywords: [
      "upload",
      "apk",
      "zip",
      "analyze",
      "app",
      "رفع",
      "تطبيق",
      "تحليل",
    ],
    description:
      "Upload an APK or a zipped project, analyze its structure in the browser and keep its fingerprint as the restore point.",
  },
  "toggle-theme": {
    group: "settings",
    permission: "write",
    agentInvocable: true,
    keywords: ["appearance", "light", "dark", "theme", "مظهر", "فاتح", "داكن"],
    description: "Switch between the light and dark color themes.",
  },
  "undo-last-change": {
    group: "settings",
    permission: "write",
    agentInvocable: true,
    keywords: ["undo", "revert", "restore", "تراجع", "استرجاع"],
    description:
      "Undo the most recent menu change that supports undo (for example a theme switch).",
  },
  "support-links": {
    group: "settings",
    permission: "read",
    agentInvocable: true,
    keywords: ["preferences", "configuration", "إعدادات"],
    description: "Open the settings page.",
  },
  dictation: {
    group: "tools",
    permission: "read",
    agentInvocable: false,
    keywords: ["voice", "microphone", "speech", "transcribe", "إملاء"],
    description: "Start or stop dictation (user gesture only).",
  },
};

export function getConversationCommandDefinition(
  id: string,
): ConversationCommandDefinition | undefined {
  return CONVERSATION_COMMAND_DEFINITIONS[id as ConversationCommandId];
}
