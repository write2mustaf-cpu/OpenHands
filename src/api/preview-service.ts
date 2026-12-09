import type { PreviewInputEvent, PreviewSessionState } from "#/types/preview";
import { previewApiUrl, previewSessionPath } from "#/utils/preview";

export class PreviewServiceError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 0) {
    super(message);
    this.name = "PreviewServiceError";
    this.code = code;
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(previewApiUrl(path), {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...init.headers,
      },
    });
  } catch (error) {
    throw new PreviewServiceError(
      "preview_unreachable",
      error instanceof Error ? error.message : String(error),
    );
  }

  const payload = (await response.json().catch(() => null)) as
    { error?: { code?: string; message?: string } } | T | null;
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } })
      ?.error;
    throw new PreviewServiceError(
      error?.code ?? "preview_request_failed",
      error?.message ?? `فشل طلب المعاينة (${response.status}).`,
      response.status,
    );
  }
  return payload as T;
}

export function ensurePreviewSession({
  conversationId,
  projectDir,
  mode,
}: {
  conversationId: string;
  projectDir: string;
  mode?: "web" | "android";
}): Promise<PreviewSessionState> {
  return request<PreviewSessionState>("/sessions", {
    method: "POST",
    body: JSON.stringify({ conversationId, projectDir, mode }),
  });
}

export function getPreviewSession(
  conversationId: string,
): Promise<PreviewSessionState> {
  return request<PreviewSessionState>(previewSessionPath(conversationId));
}

export function reloadPreview(
  conversationId: string,
): Promise<PreviewSessionState> {
  return request<PreviewSessionState>(
    previewSessionPath(conversationId, "/reload"),
    { method: "POST" },
  );
}

export function restartPreview(
  conversationId: string,
): Promise<PreviewSessionState> {
  return request<PreviewSessionState>(
    previewSessionPath(conversationId, "/restart"),
    { method: "POST" },
  );
}

export function sendPreviewInput(
  conversationId: string,
  event: PreviewInputEvent,
): Promise<{ ok: true }> {
  return request<{ ok: true }>(previewSessionPath(conversationId, "/input"), {
    method: "POST",
    body: JSON.stringify({ event }),
  });
}

export function stopPreviewSession(
  conversationId: string,
): Promise<{ ok: true }> {
  return request<{ ok: true }>(previewSessionPath(conversationId), {
    method: "DELETE",
  });
}
