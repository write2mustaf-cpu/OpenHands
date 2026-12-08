import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";

import { NoFileSelectedMessage } from "#/components/features/files-tab/no-file-selected-message";
import { I18nKey } from "#/i18n/declaration";
import { useFilesTabStore } from "#/stores/files-tab-store";
import { useWorkspaceFiles } from "#/hooks/query/use-workspace-files";
import { useWorkspaceFileContent } from "#/hooks/query/use-workspace-file-content";
import { useAutoRefreshFilesOnEdit } from "#/hooks/use-auto-refresh-files-on-edit";
import { useDownloadWorkspaceFile } from "#/hooks/use-download-workspace-file";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import {
  SIDEBAR_RAIL_COLLAPSE_MAX_WIDTH,
  useBreakpoint,
} from "#/hooks/use-breakpoint";
import { useResizableDrawerWidth } from "#/hooks/use-resizable-drawer-width";
import {
  getConversationState,
  useConversationLocalStorageState,
} from "#/utils/conversation-local-storage";
import {
  useWorkspaceMutationCounter,
  withWorkspaceCacheBuster,
} from "#/stores/use-workspace-mutation-counter";
import { FileQuickRow } from "#/components/features/files-tab/file-quick-row";
import { FileTreeView } from "#/components/features/files-tab/file-tree-view";
import { FileContentViewer } from "#/components/features/files-tab/file-content-viewer";
import { WorkspaceEditor } from "#/components/features/files-tab/workspace-editor";
import { UnsavedChangesDialog } from "#/components/features/files-tab/unsaved-changes-dialog";
import { SegmentedToggle } from "#/components/features/files-tab/segmented-toggle";
import { WorkspacePath } from "#/components/features/files-tab/workspace-path";
import { WorkspaceFileDiscoverySettings } from "#/components/features/files-tab/workspace-file-discovery-settings";
import type { ViewMode } from "#/components/features/files-tab/view-mode";
import {
  FILES_TAB_TREE_DEFAULT_WIDTH_PX,
  FILES_TAB_TREE_MAX_WIDTH_PX,
  FILES_TAB_TREE_MIN_WIDTH_PX,
  FILES_TAB_TREE_RESIZE_HANDLE_TEST_ID,
  FILES_TAB_TREE_WIDTH_STORAGE_KEY,
} from "#/components/features/files-tab/files-tab-tree.constants";
import { ResizeHandle } from "#/components/ui/resize-handle";
import RefreshIcon from "#/icons/u-refresh.svg?react";
import LinkExternalIcon from "#/icons/link-external.svg?react";
import DownloadIcon from "#/icons/u-download.svg?react";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import {
  isBufferDirty,
  useWorkspaceEditorStore,
} from "#/stores/workspace-editor-store";
import { useSaveWorkspaceFile } from "#/hooks/mutation/use-workspace-file-mutations";

/**
 * Workspace file browser. Diff/Commits live in the sibling Commits
 * conversation tab — this surface is only the file tree / content viewer.
 */
function FilesTab() {
  const { t } = useTranslation("openhands");

  // Keep the list / content caches fresh as the agent writes files.
  useAutoRefreshFilesOnEdit();

  const { data: activeConversation } = useActiveConversation();
  const workspacePath = activeConversation?.workspace?.working_dir;

  const { conversationId } = useOptionalConversationId();
  const {
    state: persistedState,
    setFilesTabContentViewMode,
    setFilesTabTreeVisible,
  } = useConversationLocalStorageState(conversationId ?? "");
  const contentViewMode = persistedState.filesTabContentViewMode;
  const isCompactViewport = useBreakpoint(SIDEBAR_RAIL_COLLAPSE_MAX_WIDTH);
  const isTreeVisible =
    persistedState.filesTabTreeVisible ?? !isCompactViewport;
  const toggleTreeVisible = useCallback(() => {
    setFilesTabTreeVisible?.(!isTreeVisible);
  }, [isTreeVisible, setFilesTabTreeVisible]);

  const treeLayoutRef = useRef<HTMLDivElement>(null);
  const {
    drawerWidth: treeWidth,
    isDragging: isTreeResizing,
    handleMouseDown: handleTreeResizeMouseDown,
  } = useResizableDrawerWidth({
    containerRef: treeLayoutRef,
    defaultWidth: FILES_TAB_TREE_DEFAULT_WIDTH_PX,
    minWidth: FILES_TAB_TREE_MIN_WIDTH_PX,
    maxWidth: FILES_TAB_TREE_MAX_WIDTH_PX,
    storageKey: FILES_TAB_TREE_WIDTH_STORAGE_KEY,
    enabled: isTreeVisible,
    edge: "left",
  });

  const filesQuery = useWorkspaceFiles();
  const paths = useMemo(() => filesQuery.data ?? [], [filesQuery.data]);

  const storedSelectedPath = useFilesTabStore((s) => s.selectedPath);
  const selectedConversationId = useFilesTabStore(
    (s) => s.selectedConversationId,
  );
  const openPaths = useFilesTabStore((s) => s.openPaths);
  const setSelectedPath = useFilesTabStore((s) => s.setSelectedPath);
  const closeOpenPath = useFilesTabStore((s) => s.closeOpenPath);
  const hydrateForConversation = useFilesTabStore(
    (s) => s.hydrateForConversation,
  );
  const selectionMode = useWorkspaceEditorStore((s) => s.selectionMode);
  const selectedPaths = useWorkspaceEditorStore((s) => s.selectedPaths);
  const toggleSelectedPath = useWorkspaceEditorStore(
    (s) => s.toggleSelectedPath,
  );
  const clearSelectedPaths = useWorkspaceEditorStore(
    (s) => s.clearSelectedPaths,
  );
  const removeBuffer = useWorkspaceEditorStore((s) => s.removeBuffer);
  const markBufferSaved = useWorkspaceEditorStore((s) => s.markBufferSaved);
  const editorBuffers = useWorkspaceEditorStore((s) => s.buffers);
  const setSplitPath = useWorkspaceEditorStore((s) => s.setSplitPath);
  const saveFileMutation = useSaveWorkspaceFile();
  const [closeCandidate, setCloseCandidate] = useState<string | null>(null);
  const [revealRequest, setRevealRequest] = useState<{
    path: string;
    token: number;
  } | null>(null);

  const handleRevealArea = useCallback(
    (areaKey: string) => {
      setFilesTabTreeVisible?.(true);
      setRevealRequest((previous) => ({
        path: areaKey,
        token: (previous?.token ?? 0) + 1,
      }));
    },
    [setFilesTabTreeVisible],
  );

  // A selection is scoped to the conversation it was made in. Ignore a path
  // that belongs to a different conversation so we never try to open a file
  // that only exists in the previous conversation's workspace (issue #1350).
  const selectedPath =
    selectedConversationId === conversationId ? storedSelectedPath : null;
  const conversationOpenPaths =
    selectedConversationId === conversationId ? openPaths : [];

  // Tag every selection with the active conversation so it can't leak into
  // the next one. Opening a path also appends it to the tab strip.
  const handleSelectFile = useCallback(
    (path: string) => {
      setSelectedPath(path, conversationId);
      // On phones the tree and editor share one column. Once a file is picked,
      // hide the tree so the editor gets the full width.
      if (isCompactViewport) setFilesTabTreeVisible?.(false);
    },
    [
      conversationId,
      isCompactViewport,
      setFilesTabTreeVisible,
      setSelectedPath,
    ],
  );

  const finalizeCloseFile = useCallback(
    (path: string) => {
      removeBuffer(path);
      if (useWorkspaceEditorStore.getState().splitPath === path) {
        setSplitPath(null);
      }
      closeOpenPath(path);
    },
    [closeOpenPath, removeBuffer, setSplitPath],
  );

  const handleCloseFile = useCallback(
    (path: string) => {
      const buffer = useWorkspaceEditorStore.getState().buffers[path];
      if (isBufferDirty(buffer)) {
        setCloseCandidate(path);
        return;
      }
      finalizeCloseFile(path);
    },
    [finalizeCloseFile],
  );

  const closeCandidateBuffer = closeCandidate
    ? editorBuffers[closeCandidate]
    : undefined;

  // Pre-fetch the selected file's content here too so the toolbar's
  // "open in new window" link can reach for its `staticUrl`. react-query
  // dedupes against `FileContentViewer`'s identical call, so this costs
  // nothing extra.
  const selectedFileContent = useWorkspaceFileContent(selectedPath);
  const mutationCounter = useWorkspaceMutationCounter((state) => state.count);
  const bumpWorkspaceMutationCounter = useWorkspaceMutationCounter(
    (state) => state.bump,
  );
  // Cloud backends return the file as a `data:` URL, which browsers refuse to
  // open as a top-level page. Open the decoded text from a same-origin blob
  // instead, typed `text/plain` so an HTML or SVG file shows its source rather
  // than running script in the canvas origin.
  const selectedFile = selectedFileContent.data;
  const isDataUrl = selectedFile?.staticUrl.startsWith("data:") ?? false;
  const blobText = isDataUrl ? (selectedFile?.text ?? null) : null;
  const [selectedFileBlobUrl, setSelectedFileBlobUrl] = useState<string | null>(
    null,
  );
  useEffect(() => {
    if (blobText === null) return undefined;
    const url = URL.createObjectURL(
      new Blob([blobText], { type: "text/plain;charset=utf-8" }),
    );
    setSelectedFileBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setSelectedFileBlobUrl(null);
    };
  }, [blobText]);
  const selectedFileStaticUrl = isDataUrl
    ? selectedFileBlobUrl
    : withWorkspaceCacheBuster(
        selectedFile?.staticUrl ?? null,
        mutationCounter,
      );
  const download = useDownloadWorkspaceFile();
  // Cloud backends hand the file back as UTF-8 text, so a Cloud file without
  // decoded text (image, PDF, binary) can't be saved faithfully until
  // OHE-3631 lands: offer no download for it, like the new-window link.
  const downloadableFile =
    selectedFile && (!isDataUrl || selectedFile.text !== null)
      ? selectedFile
      : null;

  // Restore open tabs / selection from conversation-scoped localStorage on
  // mount and when switching conversations (survives a full page refresh).
  // Read localStorage directly — the React hook mirror can briefly hold the
  // previous conversation's state until its sync effect runs.
  useEffect(() => {
    if (!conversationId) return;
    if (selectedConversationId === conversationId) return;
    const persisted = getConversationState(conversationId);
    hydrateForConversation(
      conversationId,
      persisted.filesTabOpenPaths ?? [],
      persisted.filesTabSelectedPath ?? null,
    );
  }, [conversationId, selectedConversationId, hydrateForConversation]);

  // Editor buffers are keyed by workspace-relative path, so they must not
  // survive a conversation switch where the same path means another file.
  useEffect(() => {
    if (!conversationId) return;
    useWorkspaceEditorStore.setState({
      buffers: {},
      selections: {},
      pendingEdits: {},
      splitPath: null,
      selectionMode: false,
      selectedPaths: [],
    });
  }, [conversationId]);

  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshFiles = async () => {
    setIsRefreshing(true);
    // Bumping the counter re-keys every `workspace-file-content` query, so
    // the open file refetches, and gives the rich preview's <iframe>/<img> a
    // new `?v=` URL: the only way to make them skip a cached response.
    bumpWorkspaceMutationCounter();
    try {
      await queryClient.invalidateQueries({ queryKey: ["workspace-files"] });
    } finally {
      setIsRefreshing(false);
    }
  };

  const quickRowActions = (
    <>
      <WorkspaceFileDiscoverySettings workingDir={workspacePath?.trim()} />
      <button
        type="button"
        onClick={refreshFiles}
        disabled={isRefreshing}
        aria-label={t(I18nKey.FILES$REFRESH)}
        title={t(I18nKey.FILES$REFRESH)}
        data-testid="files-tab-refresh"
        className="flex items-center justify-center w-6.5 py-1 rounded-file-action hover:enabled:bg-interactive-hover cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <RefreshIcon
          width={12.75}
          height={15}
          color="var(--oh-contrast)"
          className={isRefreshing ? "animate-spin" : ""}
        />
      </button>
    </>
  );

  return (
    <>
      <main
        className="h-full w-full flex flex-col items-stretch"
        data-testid="files-tab"
      >
        <WorkspacePath path={workspacePath} />
        {filesQuery.isTruncated && (
          <p
            role="status"
            className="border-b border-border px-3 py-2 text-xs text-muted"
          >
            {t(I18nKey.FILES$DISCOVERY_TRUNCATED, { count: paths.length })}
          </p>
        )}
        {filesQuery.isLoading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted">
            {t(I18nKey.FILES$LOADING_FILES)}
          </div>
        ) : (
          <>
            <FileQuickRow
              openPaths={conversationOpenPaths}
              selectedPath={selectedPath}
              onSelectFile={handleSelectFile}
              onCloseFile={handleCloseFile}
              isTreeVisible={isTreeVisible}
              onToggleTree={toggleTreeVisible}
              actions={quickRowActions}
            />
            <div ref={treeLayoutRef} className="flex h-full min-h-0 flex-1">
              {isTreeVisible && (
                <>
                  <aside
                    className="w-(--files-tab-tree-width) shrink-0 border-e border-border overflow-y-auto custom-scrollbar-always"
                    data-testid="files-tab-tree"
                    style={
                      {
                        "--files-tab-tree-width": `${treeWidth}px`,
                      } as CSSProperties
                    }
                  >
                    {selectionMode ? (
                      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-surface/95 px-3 py-1.5 text-[11px] text-muted backdrop-blur">
                        <span className="min-w-0 flex-1 truncate">
                          {t(I18nKey.WORKSPACE$SELECTED_COUNT, {
                            count: selectedPaths.length,
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={clearSelectedPaths}
                          className="rounded-md px-1.5 py-0.5 hover:bg-interactive-hover hover:text-content"
                        >
                          {t(I18nKey.WORKSPACE$DISMISS)}
                        </button>
                      </div>
                    ) : null}
                    <FileTreeView
                      paths={paths}
                      selectedPath={selectedPath}
                      onSelectFile={handleSelectFile}
                      selectionMode={selectionMode}
                      selectedPaths={selectedPaths}
                      onTogglePath={toggleSelectedPath}
                      revealPath={revealRequest?.path || null}
                      revealToken={revealRequest?.token}
                    />
                  </aside>
                  <ResizeHandle
                    testId={FILES_TAB_TREE_RESIZE_HANDLE_TEST_ID}
                    onMouseDown={handleTreeResizeMouseDown}
                    isDragging={isTreeResizing}
                  />
                </>
              )}
              <section
                className="flex h-full min-h-0 min-w-0 flex-1 flex-col"
                data-testid="files-tab-content"
              >
                {selectedPath ? (
                  <>
                    <div className="flex items-center gap-3 px-3 py-1.5 border-b border-border">
                      <SegmentedToggle<ViewMode>
                        ariaLabel={t(I18nKey.FILES$RICH)}
                        testId="files-tab-content-mode-toggle"
                        value={contentViewMode}
                        options={[
                          { value: "rich", label: t(I18nKey.FILES$RICH) },
                          { value: "code", label: t(I18nKey.WORKSPACE$CODE) },
                          { value: "plain", label: t(I18nKey.FILES$PLAIN) },
                        ]}
                        onChange={setFilesTabContentViewMode}
                      />
                      <div className="ms-auto flex items-center gap-1">
                        {downloadableFile ? (
                          <button
                            type="button"
                            onClick={() => download.mutate(downloadableFile)}
                            disabled={download.isPending}
                            aria-label={t(I18nKey.FILES$DOWNLOAD)}
                            title={t(I18nKey.FILES$DOWNLOAD)}
                            data-testid="files-tab-download"
                            className="flex items-center justify-center w-6.5 py-1 rounded-file-action hover:enabled:bg-interactive-hover cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-contrast"
                          >
                            <DownloadIcon width={14} height={14} />
                          </button>
                        ) : null}
                        {selectedFileStaticUrl ? (
                          <a
                            href={selectedFileStaticUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t(I18nKey.FILES$OPEN_IN_NEW_WINDOW)}
                            title={t(I18nKey.FILES$OPEN_IN_NEW_WINDOW)}
                            data-testid="files-tab-open-in-new-window"
                            className="flex items-center justify-center w-6.5 py-1 rounded-file-action hover:bg-interactive-hover cursor-pointer text-contrast"
                          >
                            <LinkExternalIcon width={14} height={14} />
                          </a>
                        ) : null}
                      </div>
                    </div>
                    {contentViewMode === "code" ? (
                      <WorkspaceEditor
                        path={selectedPath}
                        openPaths={conversationOpenPaths}
                        existingPaths={paths}
                        workingDir={workspacePath?.trim()}
                        onSelectPath={handleSelectFile}
                        onClosePath={handleCloseFile}
                      />
                    ) : (
                      <FileContentViewer
                        path={selectedPath}
                        viewMode={contentViewMode}
                      />
                    )}
                  </>
                ) : (
                  <NoFileSelectedMessage
                    paths={paths}
                    onSelectFile={handleSelectFile}
                    onRevealArea={handleRevealArea}
                  />
                )}
              </section>
            </div>
          </>
        )}
      </main>
      {closeCandidate ? (
        <UnsavedChangesDialog
          path={closeCandidate}
          onCancel={() => setCloseCandidate(null)}
          onDiscard={() => {
            finalizeCloseFile(closeCandidate);
            setCloseCandidate(null);
          }}
          onSave={async () => {
            if (closeCandidateBuffer) {
              await saveFileMutation.mutateAsync({
                path: closeCandidate,
                content: closeCandidateBuffer.value,
              });
              markBufferSaved(closeCandidate, closeCandidateBuffer.value);
            }
            finalizeCloseFile(closeCandidate);
            setCloseCandidate(null);
          }}
        />
      ) : null}
    </>
  );
}

export default FilesTab;
