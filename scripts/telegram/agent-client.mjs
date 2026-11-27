import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";

import { AGENT_TOOL_DEFAULTS } from "./constants.mjs";

export class AgentClientError extends Error {
  constructor(message, { status = 0, path = "" } = {}) {
    super(message);
    this.name = "AgentClientError";
    this.status = status;
    this.path = path;
  }
}

function mergeTools(existing) {
  const tools = Array.isArray(existing) ? [...existing] : [];
  const names = new Set(tools.map((tool) => tool?.name).filter(Boolean));
  for (const tool of AGENT_TOOL_DEFAULTS) {
    if (!names.has(tool.name)) {
      tools.push(tool);
      names.add(tool.name);
    }
  }
  return tools;
}

/**
 * Agent Server client used by the bot. It deliberately uses the same encrypted
 * settings path as the Canvas launcher: `/api/settings` with
 * `X-Expose-Secrets: encrypted`, then `secrets_encrypted: true` on create, so
 * the bot never holds a plaintext LLM key.
 */
export class AgentClient {
  constructor({
    baseUrl,
    sessionApiKey = "",
    fetchImpl = globalThis.fetch,
    logger = null,
    requestTimeoutMs = 120_000,
  }) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.sessionApiKey = sessionApiKey;
    this.fetchImpl = fetchImpl;
    this.logger = logger;
    this.requestTimeoutMs = requestTimeoutMs;
  }

  headers(extra = {}) {
    return {
      ...(this.sessionApiKey ? { "X-Session-API-Key": this.sessionApiKey } : {}),
      ...extra,
    };
  }

  async request(path, { method = "GET", body, headers = {}, signal, timeoutMs } = {}) {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: this.headers({
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      }),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs ?? this.requestTimeoutMs)])
        : AbortSignal.timeout(timeoutMs ?? this.requestTimeoutMs),
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      const detail =
        typeof data === "string"
          ? data
          : data?.detail ?? data?.error ?? response.statusText;
      throw new AgentClientError(
        `Agent Server ${method} ${path} failed (${response.status}): ${String(
          detail ?? "",
        ).slice(0, 500)}`,
        { status: response.status, path },
      );
    }
    return data;
  }

  async getSettings({ exposeSecrets = false, signal } = {}) {
    return this.request("/api/settings", {
      headers: exposeSecrets ? { "X-Expose-Secrets": "encrypted" } : {},
      signal,
    });
  }

  async getServerInfo({ signal } = {}) {
    return this.request("/server_info", { signal, timeoutMs: 10_000 });
  }

  async getMaskedSettings({ signal } = {}) {
    return this.getSettings({ exposeSecrets: false, signal });
  }

  async getModelName() {
    try {
      const settings = await this.getMaskedSettings();
      return (
        settings?.llm?.model ??
        settings?.agent_settings?.llm?.model ??
        settings?.agent_settings?.llm?.model_name ??
        null
      );
    } catch {
      return null;
    }
  }

  async createConversation({ prompt, workspace, maxIterations = 1000, signal } = {}) {
    if (!workspace) throw new Error("A workspace path is required");
    await mkdir(workspace, { recursive: true });

    const settings = await this.getSettings({ exposeSecrets: true, signal });
    const base = settings?.agent_settings ?? settings?.agentSettings;
    if (!base || typeof base !== "object") {
      throw new AgentClientError(
        "Agent Server settings do not include agent_settings. Configure a model in Agent Canvas → Settings → LLM.",
        { path: "/api/settings" },
      );
    }

    const agentSettings = structuredClone(base);
    delete agentSettings.schema_version;
    delete agentSettings.mcp_config;
    agentSettings.tools = mergeTools(agentSettings.tools);
    agentSettings.agent_context = {
      ...(agentSettings.agent_context ?? {}),
      load_public_skills: true,
      load_user_skills: true,
      load_project_skills: true,
    };

    const payload = {
      secrets_encrypted: true,
      agent_settings: agentSettings,
      workspace: { kind: "LocalWorkspace", working_dir: workspace },
      confirmation_policy: { kind: "NeverConfirm" },
      max_iterations: Math.max(10, Math.min(2000, Number(maxIterations) || 200)),
      stuck_detection: true,
      autotitle: true,
      worktree: false,
      initial_message: {
        role: "user",
        content: [{ type: "text", text: prompt }],
        run: true,
      },
    };

    const conversation = await this.request("/api/conversations", {
      method: "POST",
      body: payload,
      signal,
    });
    if (!conversation?.id) {
      throw new AgentClientError("Agent Server returned a conversation without an id", {
        path: "/api/conversations",
      });
    }
    this.logger?.info("telegram.agent.conversation-created", {
      conversationId: conversation.id,
    });
    return conversation;
  }

  async sendUserMessage(conversationId, text, { signal } = {}) {
    return this.request(`/api/conversations/${conversationId}/events`, {
      method: "POST",
      body: {
        role: "user",
        content: [{ type: "text", text }],
        run: true,
      },
      signal,
    });
  }

  async interrupt(conversationId, { signal } = {}) {
    return this.request(`/api/conversations/${conversationId}/interrupt`, {
      method: "POST",
      body: {},
      signal,
      timeoutMs: 20_000,
    });
  }

  async getConversation(conversationId, { signal } = {}) {
    return this.request(`/api/conversations/${conversationId}`, {
      signal,
      timeoutMs: 20_000,
    });
  }

  async searchEvents(conversationId, { limit = 100, signal } = {}) {
    const items = [];
    let pageId = null;
    // Walk every page so a long task's early actions are not hidden behind the
    // first 100 events. Ten pages is a safety cap, not a normal limit.
    for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
      const params = new URLSearchParams({
        limit: String(Math.min(100, Math.max(1, limit))),
        sort_order: "TIMESTAMP",
      });
      if (pageId) params.set("page_id", pageId);
      const page = await this.request(
        `/api/conversations/${conversationId}/events/search?${params.toString()}`,
        { signal, timeoutMs: 20_000 },
      );
      const batch = Array.isArray(page)
        ? page
        : Array.isArray(page?.items)
          ? page.items
          : Array.isArray(page?.events)
            ? page.events
            : [];
      items.push(...batch);
      const next = Array.isArray(page) ? null : (page?.next_page_id ?? null);
      if (!next || batch.length === 0) break;
      pageId = next;
    }
    return items;
  }

  newConversationId() {
    return randomUUID();
  }
}
