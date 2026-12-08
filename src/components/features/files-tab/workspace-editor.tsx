import { useRef, useState } from "react";
import {
  Check,
  CheckSquare,
  Columns2,
  FilePlus2,
  FolderPlus,
  Map as MapIcon,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  Save,
  Settings2,
  Sparkles,
  Timer,
  Trash2,
  Wand2,
  WrapText,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { I18nKey } from "#/i18n/declaration";
import { ViewportPopover } from "#/ui/viewport-popover";
import { useBreakpoint } from "#/hooks/use-breakpoint";
import {
  useWorkspaceFileContent,
  useWorkspaceFileContentFetcher,
} from "#/hooks/query/use-workspace-file-content";
import {
  useSaveWorkspaceFile,
  useWorkspaceFileMutations,
} from "#/hooks/mutation/use-workspace-file-mutations";
import {
  displayErrorToast,
  displaySuccessToast,
} from "#/utils/custom-toast-handlers";
import { useConversationStore } from "#/stores/conversation-store";
import {
  EDITOR_FONT_SIZE_MAX,
  EDITOR_FONT_SIZE_MIN,
  isBufferDirty,
  useWorkspaceEditorStore,
} from "#/stores/workspace-editor-store";
import { cn } from "#/utils/utils";
import {
  buildWorkspaceAiPrompt,
  type WorkspaceAiMode,
} from "#/utils/workspace-ai-prompts";
import {
  joinWorkspacePath,
  workspaceBasename,
  workspaceDirname,
} from "#/utils/workspace-absolute-path";
import { WorkspaceEditorPane } from "./workspace-editor-pane";
import {
  WorkspaceFileOperationDialog,
  type WorkspaceFileOperation,
} from "./workspace-file-operation-dialog";
import { WorkspaceAiDialog } from "./workspace-ai-dialog";
import { WorkspacePendingReviewDialog } from "./workspace-pending-review";

interface WorkspaceEditorProps {
  path: string;
  openPaths: string[];
  existingPaths?: string[];
  workingDir?: string;
  onSelectPath: (path: string) => void;
  onClosePath: (path: string) => void;
}

interface OperationState {
  operation: WorkspaceFileOperation;
  path: string;
  initialValue: string;
}

const AI_ACTIONS: Array<{
  mode: WorkspaceAiMode;
  label: I18nKey;
  instruction?: string;
}> = [
  { mode: "file", label: I18nKey.WORKSPACE$AI_EDIT_FILE },
  { mode: "selection", label: I18nKey.WORKSPACE$AI_EDIT_SELECTION },
  { mode: "files", label: I18nKey.WORKSPACE$AI_EDIT_SELECTED_FILES },
  { mode: "project", label: I18nKey.WORKSPACE$AI_EDIT_PROJECT },
  { mode: "explain", label: I18nKey.WORKSPACE$AI_EXPLAIN },
  { mode: "review", label: I18nKey.WORKSPACE$AI_REVIEW_CODE },
  {
    mode: "file",
    label: I18nKey.WORKSPACE$AI_FIX,
    instruction:
      "Find and fix the bugs, type errors, and broken behavior in this file. Keep the change focused and explain what you fixed.",
  },
  {
    mode: "file",
    label: I18nKey.WORKSPACE$AI_IMPROVE,
    instruction:
      "Improve this file for clarity, performance, accessibility, and maintainability without changing its intended behavior.",
  },
];

const FILE_OPERATION_ITEMS: Array<{
  key: WorkspaceFileOperation;
  label: I18nKey;
  Icon: typeof FilePlus2;
}> = [
  { key: "create-file", label: I18nKey.WORKSPACE$NEW_FILE, Icon: FilePlus2 },
  {
    key: "create-folder",
    label: I18nKey.WORKSPACE$NEW_FOLDER,
    Icon: FolderPlus,
  },
  { key: "rename", label: I18nKey.WORKSPACE$RENAME, Icon: Pencil },
  { key: "copy", label: I18nKey.WORKSPACE$COPY, Icon: FilePlus2 },
  { key: "move", label: I18nKey.WORKSPACE$MOVE, Icon: Columns2 },
  { key: "delete", label: I18nKey.WORKSPACE$DELETE, Icon: Trash2 },
];

function suggestCopyPath(path: string): string {
  const dir = workspaceDirname(path);
  const name = workspaceBasename(path);
  const dot = name.lastIndexOf(".");
  const copyName =
    dot > 0 ? `${name.slice(0, dot)}-copy${name.slice(dot)}` : `${name}-copy`;
  return joinWorkspacePath(dir, copyName);
}

export function WorkspaceEditor({
  path,
  openPaths,
  existingPaths = [],
  workingDir,
  onSelectPath,
  onClosePath,
}: WorkspaceEditorProps) {
  const { t } = useTranslation("openhands");
  const isMobile = useBreakpoint();
  const aiButtonRef = useRef<HTMLButtonElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [aiMode, setAiMode] = useState<WorkspaceAiMode | null>(null);
  const [operation, setOperation] = useState<OperationState | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [aiPresetInstruction, setAiPresetInstruction] = useState<string>("");

  const selectedFile = useWorkspaceFileContent(path);
  const fetchFileContent = useWorkspaceFileContentFetcher();
  const mutations = useWorkspaceFileMutations();
  const saveMutation = useSaveWorkspaceFile();
  const setMessageToSend = useConversationStore(
    (state) => state.setMessageToSend,
  );

  const selection = useWorkspaceEditorStore((state) => state.selections[path]);
  const pendingCount = useWorkspaceEditorStore(
    (state) => Object.keys(state.pendingEdits).length,
  );
  const dirtyOpenPathCount = useWorkspaceEditorStore((state) =>
    openPaths.reduce(
      (count, openPath) =>
        count + (isBufferDirty(state.buffers[openPath]) ? 1 : 0),
      0,
    ),
  );
  const splitPath = useWorkspaceEditorStore((state) => state.splitPath);
  const autosave = useWorkspaceEditorStore((state) => state.autosave);
  const viewPreferences = useWorkspaceEditorStore(
    (state) => state.viewPreferences,
  );
  const selectionMode = useWorkspaceEditorStore((state) => state.selectionMode);
  const selectedPaths = useWorkspaceEditorStore((state) => state.selectedPaths);
  const setSplitPath = useWorkspaceEditorStore((state) => state.setSplitPath);
  const setAutosave = useWorkspaceEditorStore((state) => state.setAutosave);
  const setWordWrap = useWorkspaceEditorStore((state) => state.setWordWrap);
  const setMinimap = useWorkspaceEditorStore((state) => state.setMinimap);
  const setFontSize = useWorkspaceEditorStore((state) => state.setFontSize);
  const setSelectionMode = useWorkspaceEditorStore(
    (state) => state.setSelectionMode,
  );
  const setPendingEdit = useWorkspaceEditorStore(
    (state) => state.setPendingEdit,
  );
  const removePaths = useWorkspaceEditorStore((state) => state.removePaths);
  const renamePaths = useWorkspaceEditorStore((state) => state.renamePaths);

  const dir = workspaceDirname(path);
  const savedValue = useWorkspaceEditorStore(
    (state) => state.buffers[path]?.savedValue,
  );
  const beforeContent = savedValue ?? selectedFile.data?.text ?? "";

  const saveOpenFiles = async (): Promise<boolean> => {
    const dirtyOpenPaths = openPaths.filter((openPath) =>
      isBufferDirty(useWorkspaceEditorStore.getState().buffers[openPath]),
    );
    let savedAll = true;
    for (const openPath of dirtyOpenPaths) {
      const value = useWorkspaceEditorStore.getState().buffers[openPath]?.value;
      if (value === undefined) continue;
      try {
        await saveMutation.mutateAsync({ path: openPath, content: value });
        useWorkspaceEditorStore.getState().markBufferSaved(openPath, value);
      } catch {
        // The hook already surfaced the error; keep the remaining files dirty.
        savedAll = false;
      }
    }
    return savedAll;
  };

  const openOperation = (
    operationName: WorkspaceFileOperation,
    targetPath = path,
    initialValue?: string,
  ) => {
    setMoreMenuOpen(false);
    setSettingsMenuOpen(false);
    setOperation({
      operation: operationName,
      path: targetPath,
      initialValue:
        initialValue ??
        (operationName === "create-file"
          ? joinWorkspacePath(workspaceDirname(targetPath), "untitled.txt")
          : operationName === "create-folder"
            ? joinWorkspacePath(workspaceDirname(targetPath), "new-folder")
            : operationName === "copy"
              ? suggestCopyPath(targetPath)
              : targetPath),
    });
  };

  const flushDirtyBuffer = async (targetPath: string) => {
    const buffer = useWorkspaceEditorStore.getState().buffers[targetPath];
    if (!isBufferDirty(buffer) || buffer === undefined) return;
    await saveMutation.mutateAsync({ path: targetPath, content: buffer.value });
    useWorkspaceEditorStore
      .getState()
      .markBufferSaved(targetPath, buffer.value);
  };

  const confirmOperation = async (value: string) => {
    if (!operation) return;
    const target = operation.path;
    const isWithinTarget = (candidate: string) =>
      candidate === target || candidate.startsWith(`${target}/`);
    const mapRenamedPath = (candidate: string) =>
      candidate === target
        ? value
        : candidate.startsWith(`${target}/`)
          ? `${value}${candidate.slice(target.length)}`
          : candidate;
    const affectedOpenPaths = openPaths.filter(isWithinTarget);
    const reopenRenamedPaths = () => {
      affectedOpenPaths.forEach(onClosePath);
      affectedOpenPaths.forEach((openPath) =>
        onSelectPath(mapRenamedPath(openPath)),
      );
      onSelectPath(isWithinTarget(path) ? mapRenamedPath(path) : value);
    };
    switch (operation.operation) {
      case "create-file":
        await mutations.createFile.mutateAsync({ path: value });
        onSelectPath(value);
        break;
      case "create-folder":
        await mutations.createFolder.mutateAsync({ path: value });
        break;
      case "rename":
        await flushDirtyBuffer(target);
        await mutations.renamePath.mutateAsync({ from: target, to: value });
        renamePaths(target, value);
        reopenRenamedPaths();
        break;
      case "copy":
        await flushDirtyBuffer(target);
        await mutations.copyPath.mutateAsync({ from: target, to: value });
        onSelectPath(value);
        break;
      case "move":
        await flushDirtyBuffer(target);
        await mutations.renamePath.mutateAsync({ from: target, to: value });
        renamePaths(target, value);
        reopenRenamedPaths();
        break;
      case "delete":
        await mutations.deletePath.mutateAsync({ path: target });
        removePaths(target);
        affectedOpenPaths.forEach(onClosePath);
        break;
      default:
        break;
    }
  };

  const openAi = (mode: WorkspaceAiMode, presetInstruction = "") => {
    setAiMenuOpen(false);
    setSettingsMenuOpen(false);
    setMoreMenuOpen(false);
    setAiPresetInstruction(presetInstruction);
    setAiMode(mode);
  };

  const sendAi = async (instruction: string) => {
    if (!aiMode) return;

    // The agent reads the workspace from disk, so flush local edits first or
    // it would reason about stale content.
    if (!(await saveOpenFiles())) {
      displayErrorToast(t(I18nKey.WORKSPACE$ERROR));
      throw new Error(
        "Unable to save workspace edits before sending AI request",
      );
    }
    const currentBuffers = useWorkspaceEditorStore.getState().buffers;

    const prompt = buildWorkspaceAiPrompt({
      mode: aiMode,
      instruction,
      path,
      selection: aiMode === "selection" ? selection : null,
      paths: selectedPaths,
      workspacePaths: existingPaths,
      workingDir,
    });

    if (aiMode === "file" || aiMode === "selection") {
      setPendingEdit(
        path,
        currentBuffers[path]?.savedValue ?? beforeContent,
        aiMode === "selection"
          ? t(I18nKey.WORKSPACE$AI_EDIT_SELECTION)
          : t(I18nKey.WORKSPACE$AI_EDIT_FILE),
      );
    } else if (aiMode === "files") {
      const baselines: Array<{ path: string; before: string }> = [];
      for (const selectedPath of selectedPaths) {
        let before = currentBuffers[selectedPath]?.savedValue;
        if (before === undefined) {
          // Selected files are not necessarily open, so read their on-disk
          // baseline. Never register an empty baseline: rejecting such a
          // pending edit would wipe the file.
          try {
            const content = await fetchFileContent(selectedPath);
            if (content.kind !== "text" || content.text === null) continue;
            before = content.text;
          } catch {
            displayErrorToast(t(I18nKey.WORKSPACE$ERROR));
            throw new Error(
              `Unable to read ${selectedPath} before sending AI request`,
            );
          }
        }
        baselines.push({ path: selectedPath, before });
      }
      // Register only after every baseline is available so an aborted request
      // cannot leave a partial review behind.
      for (const baseline of baselines) {
        setPendingEdit(
          baseline.path,
          baseline.before,
          t(I18nKey.WORKSPACE$AI_EDIT_FILES),
        );
      }
    }

    setMessageToSend(prompt, "conversation");
    displaySuccessToast(t(I18nKey.WORKSPACE$AI_SENT));
  };

  const splitOptions = openPaths.length > 0 ? openPaths : [path];

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-surface"
      data-testid="workspace-editor"
    >
      <div className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-2 custom-scrollbar-always">
        <span className="min-w-0 max-w-48 shrink truncate font-mono text-2xs text-muted">
          {dir ? `${dir}/` : ""}
          <span className="text-content">{workspaceBasename(path)}</span>
        </span>
        <div className="ms-auto flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => void saveOpenFiles()}
            disabled={dirtyOpenPathCount === 0 || saveMutation.isPending}
            title={t(I18nKey.WORKSPACE$SAVE)}
            aria-label={t(I18nKey.WORKSPACE$SAVE)}
            className="inline-flex size-7 items-center justify-center rounded-lg text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-35"
          >
            <Save className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setAutosave(!autosave)}
            aria-pressed={autosave}
            title={t(I18nKey.WORKSPACE$AUTOSAVE)}
            aria-label={t(I18nKey.WORKSPACE$AUTOSAVE)}
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-lg text-muted hover:bg-interactive-hover hover:text-content",
              autosave && "bg-surface-raised text-content",
            )}
          >
            <Timer className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setSelectionMode(!selectionMode)}
            aria-pressed={selectionMode}
            title={t(I18nKey.WORKSPACE$SELECT_FILES)}
            aria-label={t(I18nKey.WORKSPACE$SELECT_FILES)}
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-lg text-muted hover:bg-interactive-hover hover:text-content",
              selectionMode && "bg-surface-raised text-content",
            )}
          >
            <CheckSquare className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => {
              if (isMobile) return;
              setSplitPath(
                splitPath
                  ? null
                  : (splitOptions.find((option) => option !== path) ?? path),
              );
            }}
            disabled={isMobile}
            aria-pressed={Boolean(splitPath)}
            title={
              splitPath
                ? t(I18nKey.WORKSPACE$CLOSE_SPLIT)
                : t(I18nKey.WORKSPACE$SPLIT)
            }
            aria-label={
              splitPath
                ? t(I18nKey.WORKSPACE$CLOSE_SPLIT)
                : t(I18nKey.WORKSPACE$SPLIT)
            }
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-lg text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-35",
              splitPath && "bg-surface-raised text-content",
            )}
          >
            <Columns2 className="size-3.5" aria-hidden />
          </button>
          {pendingCount > 0 ? (
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-accent/15 px-2 text-2xs font-medium text-accent hover:bg-accent/25 dark:text-accent"
            >
              {t(I18nKey.WORKSPACE$AI_REVIEW)}
              <span className="rounded-full bg-accent px-1.5 text-3xs text-white">
                {pendingCount}
              </span>
            </button>
          ) : null}
          <button
            ref={aiButtonRef}
            type="button"
            onClick={() => {
              setMoreMenuOpen(false);
              setSettingsMenuOpen(false);
              setAiMenuOpen((open) => !open);
            }}
            aria-expanded={aiMenuOpen}
            title={t(I18nKey.WORKSPACE$AI_EDIT)}
            aria-label={t(I18nKey.WORKSPACE$AI_EDIT)}
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-lg text-muted hover:bg-interactive-hover hover:text-content",
              aiMenuOpen && "bg-surface-raised text-content",
            )}
          >
            <Sparkles className="size-3.5" aria-hidden />
          </button>
          <button
            ref={settingsButtonRef}
            type="button"
            onClick={() => {
              setAiMenuOpen(false);
              setMoreMenuOpen(false);
              setSettingsMenuOpen((open) => !open);
            }}
            aria-expanded={settingsMenuOpen}
            data-testid="workspace-editor-settings-button"
            title={t(I18nKey.WORKSPACE$EDITOR_SETTINGS)}
            aria-label={t(I18nKey.WORKSPACE$EDITOR_SETTINGS)}
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-lg text-muted hover:bg-interactive-hover hover:text-content",
              settingsMenuOpen && "bg-surface-raised text-content",
            )}
          >
            <Settings2 className="size-3.5" aria-hidden />
          </button>
          <button
            ref={moreButtonRef}
            type="button"
            onClick={() => {
              setAiMenuOpen(false);
              setSettingsMenuOpen(false);
              setMoreMenuOpen((open) => !open);
            }}
            aria-expanded={moreMenuOpen}
            title={t(I18nKey.COMMON$MORE_OPTIONS)}
            aria-label={t(I18nKey.COMMON$MORE_OPTIONS)}
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-lg text-muted hover:bg-interactive-hover hover:text-content",
              moreMenuOpen && "bg-surface-raised text-content",
            )}
          >
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <ViewportPopover
        open={aiMenuOpen}
        anchorRef={aiButtonRef}
        onClose={() => setAiMenuOpen(false)}
        side="bottom"
        align="end"
        testId="workspace-ai-menu"
      >
        <div className="w-60 rounded-xl border border-border bg-surface-raised p-1.5 shadow-xl">
          {AI_ACTIONS.map((action, index) => {
            const disabled =
              (action.mode === "selection" && !selection) ||
              (action.mode === "files" && selectedPaths.length === 0);
            return (
              <button
                key={`${action.mode}-${index}`}
                type="button"
                disabled={disabled}
                onClick={() => openAi(action.mode, action.instruction)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs text-content hover:bg-interactive-hover disabled:cursor-not-allowed disabled:opacity-40"
              >
                {action.mode === "project" ? (
                  <Wand2 className="size-3.5 text-muted" aria-hidden />
                ) : (
                  <Sparkles className="size-3.5 text-muted" aria-hidden />
                )}
                {t(action.label)}
              </button>
            );
          })}
        </div>
      </ViewportPopover>

      <ViewportPopover
        open={settingsMenuOpen}
        anchorRef={settingsButtonRef}
        onClose={() => setSettingsMenuOpen(false)}
        side="bottom"
        align="end"
        testId="workspace-editor-settings"
      >
        <div className="w-56 rounded-xl border border-border bg-surface-raised p-1.5 shadow-xl">
          <p className="px-2 pb-1 text-3xs font-medium uppercase tracking-wide text-muted">
            {t(I18nKey.WORKSPACE$EDITOR_SETTINGS)}
          </p>
          <button
            type="button"
            onClick={() => setWordWrap(!viewPreferences.wordWrap)}
            aria-pressed={viewPreferences.wordWrap}
            data-testid="workspace-editor-word-wrap"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs text-content hover:bg-interactive-hover"
          >
            <WrapText className="size-3.5 text-muted" aria-hidden />
            <span className="min-w-0 flex-1 truncate">
              {t(I18nKey.WORKSPACE$WORD_WRAP)}
            </span>
            {viewPreferences.wordWrap ? (
              <Check className="size-3.5 text-accent" aria-hidden />
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setMinimap(!viewPreferences.minimap)}
            aria-pressed={viewPreferences.minimap}
            data-testid="workspace-editor-minimap"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs text-content hover:bg-interactive-hover"
          >
            <MapIcon className="size-3.5 text-muted" aria-hidden />
            <span className="min-w-0 flex-1 truncate">
              {t(I18nKey.WORKSPACE$MINIMAP)}
            </span>
            {viewPreferences.minimap ? (
              <Check className="size-3.5 text-accent" aria-hidden />
            ) : null}
          </button>
          <div className="mt-1 flex items-center gap-1 border-t border-border px-2 pt-2 pb-1">
            <span className="min-w-0 flex-1 truncate text-xs text-content">
              {t(I18nKey.WORKSPACE$FONT_SIZE)}
            </span>
            <button
              type="button"
              onClick={() => setFontSize(viewPreferences.fontSize - 1)}
              disabled={viewPreferences.fontSize <= EDITOR_FONT_SIZE_MIN}
              aria-label={`${t(I18nKey.WORKSPACE$FONT_SIZE)} −`}
              data-testid="workspace-editor-font-size-decrease"
              className="inline-flex size-6 items-center justify-center rounded-md text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-35"
            >
              <Minus className="size-3" aria-hidden />
            </button>
            <span
              data-testid="workspace-editor-font-size-value"
              className="w-5 text-center font-mono text-2xs text-content"
            >
              {viewPreferences.fontSize}
            </span>
            <button
              type="button"
              onClick={() => setFontSize(viewPreferences.fontSize + 1)}
              disabled={viewPreferences.fontSize >= EDITOR_FONT_SIZE_MAX}
              aria-label={`${t(I18nKey.WORKSPACE$FONT_SIZE)} +`}
              data-testid="workspace-editor-font-size-increase"
              className="inline-flex size-6 items-center justify-center rounded-md text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-35"
            >
              <Plus className="size-3" aria-hidden />
            </button>
          </div>
        </div>
      </ViewportPopover>

      <ViewportPopover
        open={moreMenuOpen}
        anchorRef={moreButtonRef}
        onClose={() => setMoreMenuOpen(false)}
        side="bottom"
        align="end"
        testId="workspace-file-menu"
      >
        <div className="w-52 rounded-xl border border-border bg-surface-raised p-1.5 shadow-xl">
          {FILE_OPERATION_ITEMS.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => openOperation(key)}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs hover:bg-interactive-hover",
                key === "delete"
                  ? "text-status-error dark:text-status-error"
                  : "text-content",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {t(label)}
            </button>
          ))}
        </div>
      </ViewportPopover>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <WorkspaceEditorPane
            path={path}
            active={!splitPath}
            onClose={() => onClosePath(path)}
          />
        </div>
        {splitPath ? (
          <div className="flex min-w-0 flex-1 flex-col border-s border-border">
            <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border px-2">
              <select
                value={splitPath}
                onChange={(event) => setSplitPath(event.target.value)}
                className="min-w-0 flex-1 truncate rounded-md border border-border bg-surface px-2 py-1 font-mono text-2xs text-content"
                aria-label={t(I18nKey.WORKSPACE$SPLIT)}
              >
                {splitOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setSplitPath(null)}
                aria-label={t(I18nKey.WORKSPACE$CLOSE_SPLIT)}
                className="inline-flex size-6 items-center justify-center rounded-md text-muted hover:bg-interactive-hover hover:text-content"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <WorkspaceEditorPane path={splitPath} showHeader={false} />
            </div>
          </div>
        ) : null}
      </div>

      {operation ? (
        <WorkspaceFileOperationDialog
          operation={operation.operation}
          path={operation.path}
          initialValue={operation.initialValue}
          existingPaths={existingPaths}
          onClose={() => setOperation(null)}
          onConfirm={confirmOperation}
        />
      ) : null}

      {aiMode ? (
        <WorkspaceAiDialog
          mode={aiMode}
          path={path}
          selectionText={selection?.text}
          selectedPaths={selectedPaths}
          initialInstruction={aiPresetInstruction}
          onClose={() => setAiMode(null)}
          onSend={sendAi}
        />
      ) : null}

      {reviewOpen ? (
        <WorkspacePendingReviewDialog onClose={() => setReviewOpen(false)} />
      ) : null}
    </div>
  );
}
