export const AGENT_MEMORY_CATEGORIES = [
  "permanent",
  "preference",
  "project",
  "task",
  "note",
] as const;

export type AgentMemoryCategory = (typeof AGENT_MEMORY_CATEGORIES)[number];

export const AGENT_MEMORY_LIMITS = {
  title: 120,
  description: 300,
  scope: 200,
  content: 4000,
} as const;

export interface AgentMemoryEntry {
  id: string;
  title: string;
  description: string;
  content: string;
  category: AgentMemoryCategory;
  /** Optional project path or conversation id used to retrieve this memory. */
  scope: string;
  enabled: boolean;
  source: "user" | "agent";
  createdAt: string;
  updatedAt: string;
}

export interface AgentMemorySuggestion {
  key: string;
  title: string;
  description: string;
  content: string;
  category: AgentMemoryCategory;
  scope: string;
  sourceConversationId?: string;
  createdAt: string;
}

export interface AgentMemorySettings {
  enabled: boolean;
  autoSave: boolean;
}

export interface AgentMemoryConversationState {
  revision: number;
  syncedAt: string;
}

export interface AgentMemorySnapshot {
  version: 1;
  savedAt: string;
  memories: AgentMemoryEntry[];
  suggestions: AgentMemorySuggestion[];
  handledSuggestionKeys: string[];
  settings: AgentMemorySettings;
  revision: number;
  conversationRevisions: Record<string, AgentMemoryConversationState>;
}
