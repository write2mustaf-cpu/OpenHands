export type PreviewMode = "web" | "android";

export type PreviewStatus = "idle" | "starting" | "ready" | "error" | "stopped";

export interface PreviewErrorState {
  code: string;
  message: string;
  details?: Record<string, unknown> | null;
}

export interface PreviewSessionState {
  id: string;
  status: PreviewStatus;
  mode: PreviewMode | null;
  projectDir: string;
  url: string | null;
  error: PreviewErrorState | null;
  logs: string[];
  viewport: { width: number; height: number } | null;
  startedAt: number | null;
  lastFrameAt: number | null;
}

export interface PreviewFrame {
  data: string;
  width: number;
  height: number;
  mime: string;
}

export type PreviewInputEvent =
  | { type: "click"; x: number; y: number }
  | { type: "doubleClick"; x: number; y: number }
  | { type: "move"; x: number; y: number }
  | { type: "dragStart"; x: number; y: number }
  | { type: "dragMove"; x: number; y: number }
  | { type: "dragEnd"; x: number; y: number; x1: number; y1: number }
  | { type: "scroll"; x: number; y: number; deltaX: number; deltaY: number }
  | { type: "type"; text: string }
  | { type: "key"; key: string };

export type PreviewServerMessage =
  | { type: "state"; state: PreviewSessionState }
  | ({ type: "frame"; at?: number } & PreviewFrame)
  | { type: "log"; line: string; at: number }
  | { type: "input_error"; message: string };
