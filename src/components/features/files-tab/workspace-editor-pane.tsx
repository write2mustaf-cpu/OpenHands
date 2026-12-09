import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Editor, {
  type EditorProps,
  type Monaco,
  type OnMount,
} from "@monaco-editor/react";
import {
  Circle,
  FileText,
  Loader2,
  RotateCcw,
  Rows3,
  Save,
  TextSelect,
  Timer,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { I18nKey } from "#/i18n/declaration";
import { useBreakpoint } from "#/hooks/use-breakpoint";
import { useColorTheme } from "#/hooks/use-color-theme";
import { useWorkspaceFileContent } from "#/hooks/query/use-workspace-file-content";
import { useSaveWorkspaceFile } from "#/hooks/mutation/use-workspace-file-mutations";
import {
  isBufferDirty,
  useWorkspaceEditorStore,
} from "#/stores/workspace-editor-store";
import { resolveColorThemeAppearance } from "#/themes/color-themes";
import { getLanguageFromPath } from "#/utils/get-language-from-path";
import { cn } from "#/utils/utils";
import { workspaceBasename } from "#/utils/workspace-absolute-path";
import { FileContentViewer } from "./file-content-viewer";

interface WorkspaceEditorPaneProps {
  path: string;
  active?: boolean;
  onClose?: () => void;
  showHeader?: boolean;
}

export function WorkspaceEditorPane({
  path,
  active = true,
  onClose,
  showHeader = true,
}: WorkspaceEditorPaneProps) {
  const { t } = useTranslation("openhands");
  const isMobile = useBreakpoint();
  const colorTheme = useColorTheme();
  const isLight = resolveColorThemeAppearance(colorTheme) === "light";
  const query = useWorkspaceFileContent(path);
  const saveMutation = useSaveWorkspaceFile();
  const [remoteDismissed, setRemoteDismissed] = useState(false);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [lineCount, setLineCount] = useState(1);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);

  const buffer = useWorkspaceEditorStore((state) => state.buffers[path]);
  const initializeBuffer = useWorkspaceEditorStore(
    (state) => state.initializeBuffer,
  );
  const updateBufferValue = useWorkspaceEditorStore(
    (state) => state.updateBufferValue,
  );
  const markBufferSaved = useWorkspaceEditorStore(
    (state) => state.markBufferSaved,
  );
  const setSelection = useWorkspaceEditorStore((state) => state.setSelection);
  const selection = useWorkspaceEditorStore((state) => state.selections[path]);
  const autosave = useWorkspaceEditorStore((state) => state.autosave);
  const viewPreferences = useWorkspaceEditorStore(
    (state) => state.viewPreferences,
  );

  const text = query.data?.kind === "text" ? query.data.text : null;
  const dirty = isBufferDirty(buffer);
  const remoteChanged =
    dirty &&
    text !== null &&
    buffer !== undefined &&
    text !== buffer.remoteValue;
  const value = buffer?.value ?? text ?? "";
  const language = getLanguageFromPath(path);
  const hasBuffer = buffer !== undefined;

  useEffect(() => {
    if (text !== null) initializeBuffer(path, text);
    // `hasBuffer` (not the whole buffer) re-seeds after a conversation switch
    // clears the store without re-running on every keystroke.
  }, [text, path, initializeBuffer, hasBuffer]);

  useEffect(() => {
    setRemoteDismissed(false);
  }, [text]);

  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (model) setLineCount(model.getLineCount());
  }, [path]);

  const save = useCallback(async () => {
    const current = useWorkspaceEditorStore.getState().buffers[path]?.value;
    if (current === undefined || saveMutation.isPending) return;
    try {
      await saveMutation.mutateAsync({ path, content: current });
      markBufferSaved(path, current);
    } catch {
      // The mutation already surfaced a toast; keep the buffer dirty.
    }
  }, [path, saveMutation, markBufferSaved]);

  useEffect(() => {
    if (!autosave || !dirty || saveMutation.isPending) return undefined;
    // Never autosave over a remote edit the user has not acknowledged.
    if (remoteChanged && !remoteDismissed) return undefined;
    const timer = window.setTimeout(() => {
      void save();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    autosave,
    dirty,
    save,
    saveMutation.isPending,
    buffer?.value,
    remoteChanged,
    remoteDismissed,
  ]);

  const editorOptions = useMemo<NonNullable<EditorProps["options"]>>(
    () => ({
      automaticLayout: true,
      readOnly: false,
      domReadOnly: false,
      fontSize: viewPreferences.fontSize,
      lineHeight: Math.round(viewPreferences.fontSize * 1.55),
      fontFamily:
        '"SF Mono", "SFMono-Regular", Menlo, Monaco, Consolas, "Noto Sans Mono", "Courier New", monospace',
      minimap: {
        enabled: viewPreferences.minimap && !isMobile,
        scale: 0.75,
      },
      lineNumbers: "on",
      lineNumbersMinChars: 3,
      glyphMargin: false,
      folding: true,
      showFoldingControls: "mouseover",
      wordWrap: viewPreferences.wordWrap ? "on" : "off",
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      cursorBlinking: "smooth",
      cursorSmoothCaretAnimation: "on",
      renderLineHighlight: "all",
      roundedSelection: false,
      contextmenu: true,
      quickSuggestions: true,
      suggestOnTriggerCharacters: true,
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: true, indentation: true },
      padding: { top: 12, bottom: 24 },
      scrollbar: {
        verticalScrollbarSize: 8,
        horizontalScrollbarSize: 8,
        alwaysConsumeMouseWheel: false,
      },
      largeFileOptimizations: true,
      stickyScroll: { enabled: false },
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      renderWhitespace: "selection",
    }),
    [
      isMobile,
      viewPreferences.fontSize,
      viewPreferences.minimap,
      viewPreferences.wordWrap,
    ],
  );

  const handleMount: OnMount = useCallback(
    (editor, monaco: Monaco) => {
      editorRef.current = editor;
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        void save();
      });

      const model = editor.getModel();
      if (model) setLineCount(model.getLineCount());
      const position = editor.getPosition();
      if (position) {
        setCursor({ line: position.lineNumber, column: position.column });
      }
      editor.onDidChangeCursorPosition((event) => {
        setCursor({
          line: event.position.lineNumber,
          column: event.position.column,
        });
      });
      editor.onDidChangeModelContent(() => {
        const currentModel = editor.getModel();
        if (currentModel) setLineCount(currentModel.getLineCount());
      });

      editor.onDidChangeCursorSelection(() => {
        const model = editor.getModel();
        const selection = editor.getSelection();
        if (!model || !selection || selection.isEmpty()) {
          setSelection(path, null);
          return;
        }
        setSelection(path, {
          text: model.getValueInRange(selection),
          startLine: selection.startLineNumber,
          endLine: selection.endLineNumber,
        });
      });
      editor.focus();
    },
    [path, save, setSelection],
  );

  const handleChange = useCallback(
    (next: string | undefined) => {
      if (next !== undefined) updateBufferValue(path, next);
    },
    [path, updateBufferValue],
  );

  const reloadFromDisk = () => {
    if (text === null) return;
    useWorkspaceEditorStore.setState((state) => ({
      buffers: {
        ...state.buffers,
        [path]: { value: text, savedValue: text, remoteValue: text },
      },
    }));
    setRemoteDismissed(true);
  };

  if (query.isLoading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t(I18nKey.WORKSPACE$LOADING)}
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div
        data-testid="file-content-viewer-error"
        className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-muted"
      >
        <span>
          {(query.error as Error | undefined)?.message ??
            t(I18nKey.WORKSPACE$ERROR)}
        </span>
        <button
          type="button"
          onClick={() => void query.refetch()}
          data-testid="workspace-editor-retry"
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-content hover:bg-interactive-hover"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          {t(I18nKey.WORKSPACE$RELOAD)}
        </button>
      </div>
    );
  }

  if (query.data.kind !== "text" || text === null) {
    return <FileContentViewer path={path} viewMode="rich" />;
  }

  return (
    <div
      data-testid={`workspace-editor-pane-${path}`}
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col bg-surface",
        active && "ring-1 ring-inset ring-accent/30",
      )}
    >
      {showHeader ? (
        <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border px-2.5">
          <Circle
            className={cn(
              "size-1.5 shrink-0",
              dirty ? "fill-accent text-accent" : "fill-transparent",
            )}
            aria-hidden
          />
          <span
            className="min-w-0 truncate text-xs text-text-secondary"
            title={path}
          >
            {workspaceBasename(path)}
          </span>
          {dirty ? (
            <span className="shrink-0 text-3xs text-accent dark:text-accent">
              {t(I18nKey.WORKSPACE$UNSAVED)}
            </span>
          ) : null}
          <div className="ms-auto flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => void save()}
              disabled={!dirty || saveMutation.isPending}
              title={t(I18nKey.WORKSPACE$SAVE)}
              aria-label={t(I18nKey.WORKSPACE$SAVE)}
              aria-keyshortcuts="Control+S Meta+S"
              data-testid={`workspace-editor-save-${path}`}
              className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-35"
            >
              <Save className="size-3.5" aria-hidden />
            </button>
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                title={t(I18nKey.FILES$CLOSE_TAB, { path })}
                aria-label={t(I18nKey.FILES$CLOSE_TAB, { path })}
                className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-interactive-hover hover:text-content"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {remoteChanged && !remoteDismissed ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 border-b border-accent/30 bg-accent/10 px-3 py-2 text-xs text-accent dark:text-accent"
        >
          <span className="min-w-0 flex-1">
            {t(I18nKey.WORKSPACE$FILE_CHANGED)}
          </span>
          <button
            type="button"
            onClick={reloadFromDisk}
            className="inline-flex items-center gap-1 rounded-md border border-accent/40 px-2 py-1 font-medium hover:bg-accent/15"
          >
            <RotateCcw className="size-3" aria-hidden />
            {t(I18nKey.WORKSPACE$RELOAD)}
          </button>
          <button
            type="button"
            onClick={() => setRemoteDismissed(true)}
            className="rounded-md px-2 py-1 hover:bg-accent/15"
          >
            {t(I18nKey.WORKSPACE$DISMISS)}
          </button>
        </div>
      ) : null}

      <div
        dir="ltr"
        data-testid="workspace-editor-monaco"
        className="relative min-h-0 flex-1"
      >
        <Editor
          path={path}
          value={value}
          language={language}
          theme={isLight ? "vs" : "vs-dark"}
          onMount={handleMount}
          onChange={handleChange}
          loading={
            <div className="flex h-full items-center justify-center text-sm text-muted">
              {t(I18nKey.WORKSPACE$LOADING)}
            </div>
          }
          options={editorOptions}
        />
        {value.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-muted">
            <FileText className="size-7 opacity-40" aria-hidden />
            <p className="text-xs">{t(I18nKey.WORKSPACE$FILE_EMPTY)}</p>
          </div>
        ) : null}
      </div>

      <div
        data-testid="workspace-editor-status"
        className="flex h-6 shrink-0 items-center gap-2.5 overflow-hidden border-t border-border bg-surface px-2.5 text-3xs text-muted"
      >
        <span className="shrink-0 font-mono uppercase tracking-wide">
          {language}
        </span>
        <span
          className="inline-flex shrink-0 items-center gap-1"
          aria-label={t(I18nKey.WORKSPACE$LINE_COUNT, { count: lineCount })}
          title={t(I18nKey.WORKSPACE$LINE_COUNT, { count: lineCount })}
        >
          <Rows3 className="size-3" aria-hidden />
          {lineCount}
        </span>
        {selection ? (
          <span
            className="hidden shrink-0 items-center gap-1 sm:inline-flex"
            aria-label={t(I18nKey.WORKSPACE$SELECTION_LENGTH, {
              count: selection.text.length,
            })}
            title={t(I18nKey.WORKSPACE$SELECTION_LENGTH, {
              count: selection.text.length,
            })}
          >
            <TextSelect className="size-3" aria-hidden />
            {selection.text.length}
          </span>
        ) : null}
        <span className="ms-auto inline-flex shrink-0 items-center gap-1 font-mono">
          {t(I18nKey.WORKSPACE$CURSOR_POSITION, {
            line: cursor.line,
            column: cursor.column,
          })}
        </span>
        {autosave ? (
          <span className="hidden shrink-0 items-center gap-1 md:inline-flex">
            <Timer className="size-3" aria-hidden />
            {t(I18nKey.WORKSPACE$AUTOSAVE)}
          </span>
        ) : null}
        <span
          role="status"
          aria-live="polite"
          className={cn(
            "inline-flex shrink-0 items-center gap-1",
            dirty && !saveMutation.isPending
              ? "text-accent dark:text-accent"
              : "text-muted",
          )}
        >
          {saveMutation.isPending ? (
            <Loader2 className="size-3 animate-spin" aria-hidden />
          ) : (
            <Circle
              className={cn(
                "size-1.5",
                dirty ? "fill-accent text-accent" : "fill-transparent",
              )}
              aria-hidden
            />
          )}
          {saveMutation.isPending
            ? t(I18nKey.WORKSPACE$SAVING)
            : dirty
              ? t(I18nKey.WORKSPACE$UNSAVED)
              : t(I18nKey.WORKSPACE$SAVED)}
        </span>
      </div>
    </div>
  );
}
