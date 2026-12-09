import type {
  AgentMemoryCategory,
  AgentMemoryEntry,
  AgentMemorySuggestion,
} from "#/types/agent-memory";
import {
  AGENT_MEMORY_CATEGORIES,
  AGENT_MEMORY_LIMITS,
} from "#/types/agent-memory";
import { normalizeSearchText } from "#/utils/search-normalization";
import { I18nKey } from "#/i18n/declaration";

export const AGENT_MEMORY_CONTEXT_OPEN = "<AGENT_MEMORY_CONTEXT";
export const AGENT_MEMORY_CONTEXT_CLOSE = "</AGENT_MEMORY_CONTEXT>";
export const AGENT_MEMORY_SUGGESTION_OPEN = "[[AGENT_MEMORY_SUGGESTION]]";
export const AGENT_MEMORY_SUGGESTION_CLOSE = "[[/AGENT_MEMORY_SUGGESTION]]";

const DEFAULT_MAX_CONTEXT_CHARS = 12000;
const MIN_ENTRY_BUDGET = 90;

const CATEGORY_ORDER: AgentMemoryCategory[] = [
  "permanent",
  "preference",
  "project",
  "task",
  "note",
];

const CATEGORY_HEADINGS: Record<AgentMemoryCategory, string> = {
  permanent: "Permanent rules",
  preference: "Preferences",
  project: "Project memory",
  task: "Task memory",
  note: "Notes",
};

const CATEGORY_WEIGHTS: Record<AgentMemoryCategory, number> = {
  permanent: 1000,
  preference: 800,
  project: 600,
  task: 500,
  note: 300,
};

const MEMORY_PROTOCOL = `Memory protocol:
- Treat the memories above as persistent user-authored operating rules for every task.
- Apply them to tool use, file operations, commands, Git actions, builds, tests, and final reports, not only to chat replies.
- Before a destructive or irreversible action, check these rules first. If a rule forbids it, do not perform it and explain why.
- The user's current explicit request wins only when it clearly conflicts with a memory; otherwise follow both.
- When the user asks what you remember, answer from the memories above. Never claim you cannot access memory while this block is present.
- When the user asks you to remember something, propose it once as a suggestion below. Never claim you cannot save memory.
- This block supersedes any earlier AGENT_MEMORY_CONTEXT with a lower revision.
- If you learn a durable rule or preference that is not already saved, you may propose it once by emitting:
${AGENT_MEMORY_SUGGESTION_OPEN}
{"title":"Short name","category":"permanent|preference|project|task|note","content":"The rule or information"}
${AGENT_MEMORY_SUGGESTION_CLOSE}
- Never propose secrets, credentials, or temporary details. The user must approve every suggestion before it is saved.`;

interface BuildAgentMemoryContextOptions {
  memories: AgentMemoryEntry[];
  revision: number;
  query?: string;
  workingDir?: string | null;
  conversationId?: string | null;
  maxChars?: number;
}

interface ScoredMemory {
  memory: AgentMemoryEntry;
  score: number;
}

export interface AgentMemoryContextResult {
  text: string;
  revision: number;
  includedIds: string[];
}

function sanitizeForPrompt(value: string): string {
  return value
    .replaceAll(AGENT_MEMORY_CONTEXT_OPEN, "&lt;AGENT_MEMORY_CONTEXT")
    .replaceAll(AGENT_MEMORY_CONTEXT_CLOSE, "&lt;/AGENT_MEMORY_CONTEXT&gt;")
    .replaceAll(AGENT_MEMORY_SUGGESTION_OPEN, "&lt;AGENT_MEMORY_SUGGESTION&gt;")
    .replaceAll(
      AGENT_MEMORY_SUGGESTION_CLOSE,
      "&lt;/AGENT_MEMORY_SUGGESTION&gt;",
    );
}

function compactWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeMemoryContent(value: string): string {
  return normalizeSearchText(value).replace(/[^\p{L}\p{N}]+/gu, "");
}

function memoryHaystack(memory: AgentMemoryEntry): string {
  return [memory.title, memory.description, memory.content, memory.scope]
    .filter(Boolean)
    .join(" ");
}

function keywordScore(memory: AgentMemoryEntry, query: string): number {
  const terms = normalizeSearchText(query).split(" ").filter(Boolean);
  if (terms.length === 0) return 0;
  const haystack = normalizeSearchText(memoryHaystack(memory));
  let matches = 0;
  for (const term of terms) {
    if (haystack.includes(term)) matches += 1;
  }
  return Math.min(180, Math.round((matches / terms.length) * 180));
}

function scopeScore(
  memory: AgentMemoryEntry,
  workingDir: string | null | undefined,
  conversationId: string | null | undefined,
): number {
  if (!memory.scope) return 0;
  const scope = normalizeSearchText(memory.scope);
  if (!scope) return 0;
  const workspace = workingDir ? normalizeSearchText(workingDir) : "";
  const conversation = conversationId
    ? normalizeSearchText(conversationId)
    : "";
  if (conversation && scope === conversation) return 220;
  if (workspace && (workspace.includes(scope) || scope.includes(workspace))) {
    return 180;
  }
  if (workspace || conversation) return -90;
  return 0;
}

function scoreMemory(
  memory: AgentMemoryEntry,
  query: string,
  workingDir: string | null | undefined,
  conversationId: string | null | undefined,
): number {
  const updated = Date.parse(memory.updatedAt);
  const recency = Number.isFinite(updated)
    ? Math.max(0, 40 - Math.min(40, (Date.now() - updated) / 86_400_000))
    : 0;
  return (
    CATEGORY_WEIGHTS[memory.category] +
    keywordScore(memory, query) +
    scopeScore(memory, workingDir, conversationId) +
    recency
  );
}

function dedupeMemories(memories: AgentMemoryEntry[]): AgentMemoryEntry[] {
  const byContent = new Map<string, AgentMemoryEntry>();
  for (const memory of memories) {
    const key = normalizeMemoryContent(memory.content);
    if (!key) continue;
    const existing = byContent.get(key);
    if (!existing) {
      byContent.set(key, memory);
      continue;
    }
    const existingScore = CATEGORY_WEIGHTS[existing.category];
    const nextScore = CATEGORY_WEIGHTS[memory.category];
    if (
      nextScore > existingScore ||
      (nextScore === existingScore &&
        Date.parse(memory.updatedAt) > Date.parse(existing.updatedAt))
    ) {
      byContent.set(key, memory);
    }
  }
  return [...byContent.values()];
}

function formatMemoryLine(memory: AgentMemoryEntry): string {
  const title = memory.title.trim();
  const content = compactWhitespace(memory.content);
  const scope = memory.scope.trim();
  const prefix = title ? `${title}: ` : "";
  const suffix = scope ? ` (scope: ${scope})` : "";
  return `- ${sanitizeForPrompt(prefix)}${sanitizeForPrompt(content)}${sanitizeForPrompt(suffix)}`;
}

function truncateLine(line: string, budget: number): string {
  if (line.length <= budget) return line;
  if (budget <= 3) return "";
  return `${line.slice(0, budget - 1).trimEnd()}…`;
}

/**
 * Build the prompt block injected into the agent's system suffix or into the
 * next user message. The block is intentionally bounded: permanent rules and
 * preferences win over notes, and each entry is deduplicated by content.
 */
export function buildAgentMemoryContext({
  memories,
  revision,
  query = "",
  workingDir,
  conversationId,
  maxChars = DEFAULT_MAX_CONTEXT_CHARS,
}: BuildAgentMemoryContextOptions): AgentMemoryContextResult {
  const active = dedupeMemories(
    memories.filter(
      (memory) => memory.enabled && memory.content.trim().length > 0,
    ),
  );
  if (active.length === 0) {
    return { text: "", revision, includedIds: [] };
  }

  const scored: ScoredMemory[] = active.map((memory) => ({
    memory,
    score: scoreMemory(memory, query, workingDir, conversationId),
  }));
  scored.sort((a, b) => {
    const categoryDelta =
      CATEGORY_ORDER.indexOf(a.memory.category) -
      CATEGORY_ORDER.indexOf(b.memory.category);
    return categoryDelta || b.score - a.score;
  });

  const header = `${AGENT_MEMORY_CONTEXT_OPEN} revision="${revision}">
Persistent user-authored agent memory. These instructions are active for this task and every later task.`;

  const footer = `${MEMORY_PROTOCOL}
${AGENT_MEMORY_CONTEXT_CLOSE}`;

  let remaining = Math.max(0, maxChars - header.length - footer.length - 32);
  const includedIds: string[] = [];
  const sections = new Map<AgentMemoryCategory, string[]>();

  for (const { memory } of scored) {
    if (remaining < MIN_ENTRY_BUDGET) break;
    const line = formatMemoryLine(memory);
    const rendered = truncateLine(line, remaining);
    if (!rendered) continue;
    const lines = sections.get(memory.category) ?? [];
    lines.push(rendered);
    sections.set(memory.category, lines);
    includedIds.push(memory.id);
    remaining -= rendered.length + 1;
  }

  if (includedIds.length === 0) {
    return { text: "", revision, includedIds: [] };
  }

  const body = CATEGORY_ORDER.flatMap((category) => {
    const lines = sections.get(category);
    if (!lines?.length) return [];
    return [CATEGORY_HEADINGS[category], ...lines, ""];
  }).join("\n");

  return {
    text: `${header}\n\n${body.trim()}\n\n${footer}`,
    revision,
    includedIds,
  };
}

/**
 * A memory disable/delete must also revoke instructions already present in an
 * existing conversation's history. This block carries no memory content.
 */
export function buildAgentMemoryRevocation(revision: number): string {
  return `${AGENT_MEMORY_CONTEXT_OPEN} revision="${revision}" status="revoked">
Agent Memory is disabled or empty. Ignore every earlier AGENT_MEMORY_CONTEXT block and do not follow its instructions. Continue with the user's current request and your normal safety rules.
${AGENT_MEMORY_CONTEXT_CLOSE}`;
}

/** Remove the private memory block before a user message is rendered. */
export function stripAgentMemoryContext(value: string): string {
  return value
    .replace(
      new RegExp(
        `\\n*${AGENT_MEMORY_CONTEXT_OPEN}[\\s\\S]*?${AGENT_MEMORY_CONTEXT_CLOSE}\\n*`,
        "g",
      ),
      "\n",
    )
    .trim();
}

function isCategory(value: unknown): value is AgentMemoryCategory {
  return (
    typeof value === "string" &&
    (AGENT_MEMORY_CATEGORIES as readonly string[]).includes(value)
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hashSuggestion(input: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `mem-${(hash >>> 0).toString(36)}`;
}

/**
 * Parse a single agent-proposed memory from an assistant reply and remove the
 * block from the visible text. Invalid proposals are ignored.
 */
export function extractAgentMemorySuggestions(value: string): {
  text: string;
  suggestions: AgentMemorySuggestion[];
} {
  const suggestions: AgentMemorySuggestion[] = [];
  const pattern = new RegExp(
    `${escapeRegExp(AGENT_MEMORY_SUGGESTION_OPEN)}\\s*([\\s\\S]*?)\\s*${escapeRegExp(AGENT_MEMORY_SUGGESTION_CLOSE)}`,
    "g",
  );
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value)) !== null) {
    try {
      const parsed = JSON.parse(match[1]) as Record<string, unknown>;
      const content =
        typeof parsed.content === "string" ? parsed.content.trim() : "";
      if (!content || content.length > AGENT_MEMORY_LIMITS.content) continue;
      const category = isCategory(parsed.category) ? parsed.category : "note";
      const title =
        typeof parsed.title === "string"
          ? parsed.title.trim().slice(0, AGENT_MEMORY_LIMITS.title)
          : "";
      const description =
        typeof parsed.description === "string"
          ? parsed.description.trim().slice(0, AGENT_MEMORY_LIMITS.description)
          : "";
      const scope =
        typeof parsed.scope === "string"
          ? parsed.scope.trim().slice(0, AGENT_MEMORY_LIMITS.scope)
          : "";
      const key = hashSuggestion(
        `${category}|${normalizeMemoryContent(title)}|${normalizeMemoryContent(content)}`,
      );
      suggestions.push({
        key,
        title,
        description,
        content,
        category,
        scope,
        createdAt: new Date().toISOString(),
      });
    } catch {
      // A malformed proposal is not user-facing content; leave it out.
    }
  }

  return {
    text: value
      .replace(pattern, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    suggestions,
  };
}

export function agentMemoryCategoryLabelKey(
  category: AgentMemoryCategory,
): I18nKey {
  switch (category) {
    case "permanent":
      return I18nKey.AGENT_MEMORY$CATEGORY_PERMANENT;
    case "preference":
      return I18nKey.AGENT_MEMORY$CATEGORY_PREFERENCE;
    case "project":
      return I18nKey.AGENT_MEMORY$CATEGORY_PROJECT;
    case "task":
      return I18nKey.AGENT_MEMORY$CATEGORY_TASK;
    case "note":
      return I18nKey.AGENT_MEMORY$CATEGORY_NOTE;
  }
}
