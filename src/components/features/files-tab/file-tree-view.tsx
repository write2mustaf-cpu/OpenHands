import {
  type KeyboardEvent,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Check, ChevronsDownUp, ChevronsUpDown, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import FileIcon from "#/icons/file.svg?react";
import FolderIcon from "#/icons/folder.svg?react";
import { I18nKey } from "#/i18n/declaration";
import {
  buildFileTree,
  countFiles,
  type FileTreeNode,
} from "#/utils/file-tree";
import { matchesSearchText } from "#/utils/search-normalization";
import {
  workspaceBasename,
  workspaceDirname,
} from "#/utils/workspace-absolute-path";
import { cn } from "#/utils/utils";
import {
  ICON_GLYPH_SMALL_SIZE_CLASS,
  iconButtonSmallClassName,
} from "#/utils/icon-button-classes";
import { TreeNode } from "./tree-node";

interface FileTreeViewProps {
  paths: string[];
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
  selectionMode?: boolean;
  selectedPaths?: string[];
  onTogglePath?: (path: string) => void;
  revealPath?: string | null;
  revealToken?: number;
}

export function FileTreeView({
  paths,
  selectedPath,
  onSelectFile,
  selectionMode = false,
  selectedPaths = [],
  onTogglePath,
  revealPath = null,
  revealToken,
}: FileTreeViewProps) {
  const { t } = useTranslation("openhands");
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [areaFilter, setAreaFilter] = useState("");
  const areaOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const path of paths) {
      const separator = path.indexOf("/");
      const key = separator === -1 ? "__root__" : path.slice(0, separator);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort(([a], [b]) => {
        if (a === "__root__") return 1;
        if (b === "__root__") return -1;
        return a.localeCompare(b);
      })
      .map(([key, count]) => ({
        key,
        count,
        label: key === "__root__" ? t(I18nKey.FILES$ROOT_FILES) : key,
      }));
  }, [paths, t]);

  const filteredPaths = useMemo(() => {
    if (!areaFilter) return paths;
    if (areaFilter === "__root__") {
      return paths.filter((path) => !path.includes("/"));
    }
    return paths.filter((path) => path.startsWith(`${areaFilter}/`));
  }, [areaFilter, paths]);

  const root = useMemo(() => buildFileTree(filteredPaths), [filteredPaths]);
  const rootDirectories = root.children.filter((child) => child.isDirectory);
  const rootFiles = root.children.filter((child) => !child.isDirectory);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    if (revealToken === undefined && !revealPath) return;
    const separator = revealPath ? revealPath.indexOf("/") : -1;
    const area = revealPath
      ? separator === -1
        ? revealPath
        : revealPath.slice(0, separator)
      : "__root__";
    setAreaFilter(area);
    if (!revealPath) return;
    const parts = revealPath.split("/").filter(Boolean);
    const prefixes = parts.map((_, index) =>
      parts.slice(0, index + 1).join("/"),
    );
    setExpandedPaths((previous) => {
      const next = new Set(previous);
      let changed = false;
      for (const prefix of prefixes) {
        if (!next.has(prefix)) {
          next.add(prefix);
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [revealPath, revealToken]);

  useEffect(() => {
    if (!areaFilter) return;
    if (!areaOptions.some((option) => option.key === areaFilter)) {
      setAreaFilter("");
    }
  }, [areaFilter, areaOptions]);

  const toggleDirectory = useCallback((path: string) => {
    setExpandedPaths((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const allDirectoryPaths = useMemo(() => {
    const directories: string[] = [];
    const visit = (node: FileTreeNode) => {
      if (!node.isDirectory) return;
      directories.push(node.path);
      node.children.forEach(visit);
    };
    root.children.forEach(visit);
    return directories;
  }, [root]);

  const expandAll = useCallback(() => {
    setExpandedPaths(new Set(allDirectoryPaths));
  }, [allDirectoryPaths]);

  const collapseAll = useCallback(() => {
    setExpandedPaths(new Set());
  }, []);

  const handleTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    const currentRow = target?.closest<HTMLElement>("[data-file-tree-row]");
    if (!currentRow) return;
    const rows = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        "[data-file-tree-row]",
      ),
    ];
    const index = rows.indexOf(currentRow);
    if (index === -1) return;

    const focusRow = (nextIndex: number) => {
      const next = rows[nextIndex];
      if (!next) return;
      event.preventDefault();
      next.focus();
    };
    const depth = Number(currentRow.dataset.treeDepth ?? "0");

    switch (event.key) {
      case "ArrowDown":
        focusRow(index + 1);
        break;
      case "ArrowUp":
        focusRow(index - 1);
        break;
      case "Home":
        focusRow(0);
        break;
      case "End":
        focusRow(rows.length - 1);
        break;
      case "ArrowRight":
        if (currentRow.dataset.treeKind !== "directory") return;
        if (currentRow.getAttribute("aria-expanded") !== "true") {
          event.preventDefault();
          currentRow.click();
          return;
        }
        if (Number(rows[index + 1]?.dataset.treeDepth ?? "0") > depth) {
          focusRow(index + 1);
        }
        break;
      case "ArrowLeft":
        if (
          currentRow.dataset.treeKind === "directory" &&
          currentRow.getAttribute("aria-expanded") === "true"
        ) {
          event.preventDefault();
          currentRow.click();
          return;
        }
        for (let i = index - 1; i >= 0; i -= 1) {
          if (Number(rows[i].dataset.treeDepth ?? "0") < depth) {
            focusRow(i);
            return;
          }
        }
        break;
      default:
        break;
    }
  };

  const searchResults = useMemo(() => {
    if (!deferredQuery.trim()) return [];
    return filteredPaths.filter((path) =>
      matchesSearchText(path, deferredQuery),
    );
  }, [deferredQuery, filteredPaths]);

  const searchGroups = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const path of searchResults) {
      const separator = path.indexOf("/");
      const key = separator === -1 ? "" : path.slice(0, separator);
      const group = groups.get(key) ?? [];
      group.push(path);
      groups.set(key, group);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => {
        if (!a) return 1;
        if (!b) return -1;
        return a.localeCompare(b);
      })
      .map(([key, files]) => ({ key, files }));
  }, [searchResults]);

  if (root.children.length === 0) {
    return (
      <div className="px-3 py-4 text-sm text-muted">
        {t(I18nKey.FILES$NO_FILES)}
      </div>
    );
  }

  const searching = deferredQuery.trim().length > 0;

  const activatePath = (path: string) => {
    if (selectionMode && onTogglePath) {
      onTogglePath(path);
      return;
    }
    onSelectFile(path);
  };

  return (
    <div
      className="flex min-h-full flex-col"
      data-testid="file-tree-search"
      onKeyDown={handleTreeKeyDown}
    >
      <div className="sticky top-0 z-10 border-b border-border bg-surface/95 px-2 py-1.5 backdrop-blur">
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            type="search"
            dir="auto"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setQuery("");
                return;
              }
              if (event.key === "Enter" && searchResults.length > 0) {
                event.preventDefault();
                activatePath(searchResults[0]);
              }
            }}
            placeholder={t(I18nKey.FILES$SEARCH_FILES)}
            aria-label={t(I18nKey.FILES$SEARCH_FILES)}
            aria-controls="file-tree-search-results"
            autoComplete="off"
            spellCheck={false}
            data-testid="file-tree-search-input"
            className="h-7 w-full rounded-md border border-border bg-surface-raised ps-7 pe-7 text-xs text-content outline-none placeholder:text-muted focus:border-accent"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t(I18nKey.COMMAND_MENU$CLEAR_SEARCH_LABEL)}
              title={t(I18nKey.COMMAND_MENU$CLEAR_SEARCH_LABEL)}
              data-testid="file-tree-search-clear"
              className="absolute end-1 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-muted hover:bg-interactive-hover hover:text-content"
            >
              <X className="size-3" aria-hidden />
            </button>
          ) : null}
        </div>
        {!searching ? (
          <div className="mt-1 flex items-center justify-between gap-1 px-0.5">
            <select
              value={areaFilter}
              onChange={(event) => setAreaFilter(event.target.value)}
              dir="auto"
              aria-label={t(I18nKey.FILES$WORKSPACE_AREAS)}
              data-testid="file-tree-area-filter"
              className="h-6 min-w-0 flex-1 rounded-sm border border-border bg-surface-raised px-1 text-2xs text-content outline-none focus:border-accent focus-visible:outline-2 focus-visible:outline-focus"
            >
              <option value="">{t(I18nKey.FILES$ALL_AREAS)}</option>
              {areaOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label} ({option.count})
                </option>
              ))}
            </select>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={expandAll}
                aria-label={t(I18nKey.FILES$EXPAND_ALL)}
                title={t(I18nKey.FILES$EXPAND_ALL)}
                data-testid="file-tree-expand-all"
                data-button-3d="flat"
                className={cn(
                  iconButtonSmallClassName,
                  "rounded-md hover:bg-interactive-hover hover:text-contrast",
                )}
              >
                <ChevronsUpDown
                  className={ICON_GLYPH_SMALL_SIZE_CLASS}
                  aria-hidden
                />
              </button>
              <button
                type="button"
                onClick={collapseAll}
                aria-label={t(I18nKey.FILES$COLLAPSE_ALL)}
                title={t(I18nKey.FILES$COLLAPSE_ALL)}
                data-testid="file-tree-collapse-all"
                data-button-3d="flat"
                className={cn(
                  iconButtonSmallClassName,
                  "rounded-md hover:bg-interactive-hover hover:text-contrast",
                )}
              >
                <ChevronsDownUp
                  className={ICON_GLYPH_SMALL_SIZE_CLASS}
                  aria-hidden
                />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {searching ? (
        searchResults.length > 0 ? (
          <ul
            id="file-tree-search-results"
            data-testid="file-tree-search-results"
            className="py-1"
          >
            {searchGroups.map((group) => (
              <li
                key={group.key || "root"}
                data-testid={`file-tree-search-area-${group.key || "root"}`}
              >
                <div className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-2xs font-medium tracking-wide text-muted">
                  {group.key ? (
                    <FolderIcon className="size-3 shrink-0" />
                  ) : (
                    <FileIcon className="size-3 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {group.key || t(I18nKey.FILES$ROOT_FILES)}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {group.files.length}
                  </span>
                </div>
                <ul>
                  {group.files.map((path) => {
                    const name = workspaceBasename(path);
                    const dir = workspaceDirname(path);
                    const relativeDir =
                      group.key && dir.startsWith(`${group.key}/`)
                        ? dir.slice(group.key.length + 1)
                        : "";
                    const isSelected = selectedPath === path;
                    const isChecked = selectedPaths.includes(path);
                    return (
                      <li key={path}>
                        <button
                          type="button"
                          onClick={() => activatePath(path)}
                          aria-pressed={selectionMode ? isChecked : undefined}
                          data-testid={`file-tree-search-result-${path}`}
                          className={cn(
                            "flex w-full items-center gap-2 px-3 py-1.5 text-start text-sm",
                            "hover:bg-tertiary cursor-pointer",
                            isSelected || isChecked
                              ? "bg-interactive-hover text-contrast"
                              : "text-text-tertiary",
                          )}
                        >
                          {selectionMode ? (
                            <span
                              aria-hidden
                              className={cn(
                                "inline-flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border",
                                isChecked
                                  ? "border-contrast bg-contrast text-contrast-foreground"
                                  : "border-accent/50 text-transparent",
                              )}
                            >
                              {isChecked ? (
                                <Check className="size-2.5" strokeWidth={3} />
                              ) : null}
                            </span>
                          ) : (
                            <FileIcon className="size-3.5 shrink-0" />
                          )}
                          <span className="min-w-0 flex-1 truncate">
                            <span className="text-contrast">{name}</span>
                            {relativeDir ? (
                              <span className="ms-1.5 text-2xs text-muted">
                                {relativeDir}/
                              </span>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p
            id="file-tree-search-results"
            data-testid="file-tree-search-empty"
            className="px-3 py-4 text-sm text-muted"
          >
            {t(I18nKey.FILES$SEARCH_NO_RESULTS)}
          </p>
        )
      ) : (
        <ul
          className="py-1 custom-scrollbar-always"
          data-testid="file-tree-view"
        >
          {rootDirectories.map((child) => (
            <TreeNode
              key={child.path}
              node={child}
              depth={0}
              fileCount={countFiles(child)}
              selectedPath={selectedPath}
              onSelectFile={onSelectFile}
              selectionMode={selectionMode}
              selectedPaths={selectedPaths}
              onTogglePath={onTogglePath}
              expandedPaths={expandedPaths}
              onToggleDirectory={toggleDirectory}
            />
          ))}
          {rootFiles.length > 0 ? (
            <>
              <li
                data-testid="file-tree-root-files-label"
                className="flex items-center gap-1 px-3 pb-1 pt-2 text-2xs font-medium tracking-wide text-muted"
              >
                <span className="min-w-0 truncate">
                  {t(I18nKey.FILES$ROOT_FILES)}
                </span>
                <span className="shrink-0 rounded-full bg-interactive-hover px-1.5 tabular-nums">
                  {rootFiles.length}
                </span>
              </li>
              {rootFiles.map((child) => (
                <TreeNode
                  key={child.path}
                  node={child}
                  depth={0}
                  selectedPath={selectedPath}
                  onSelectFile={onSelectFile}
                  selectionMode={selectionMode}
                  selectedPaths={selectedPaths}
                  onTogglePath={onTogglePath}
                  expandedPaths={expandedPaths}
                  onToggleDirectory={toggleDirectory}
                />
              ))}
            </>
          ) : null}
        </ul>
      )}
    </div>
  );
}
