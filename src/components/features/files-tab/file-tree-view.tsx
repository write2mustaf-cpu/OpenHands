import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "lucide-react";

import { I18nKey } from "#/i18n/declaration";
import { buildFileTree } from "#/utils/file-tree";
import { matchesSearchText } from "#/utils/search-normalization";
import { TreeNode } from "./tree-node";

interface FileTreeViewProps {
  paths: string[];
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
}

export function FileTreeView({
  paths,
  selectedPath,
  onSelectFile,
}: FileTreeViewProps) {
  const { t } = useTranslation("openhands");
  const [query, setQuery] = useState("");
  const isFiltering = query.trim().length > 0;

  const visiblePaths = useMemo(
    () =>
      isFiltering
        ? paths.filter((path) => matchesSearchText(path, query))
        : paths,
    [isFiltering, paths, query],
  );
  const root = useMemo(() => buildFileTree(visiblePaths), [visiblePaths]);

  return (
    <div>
      <div className="px-2 pb-1 pt-2">
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted"
          />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(I18nKey.FILES$SEARCH_PLACEHOLDER)}
            aria-label={t(I18nKey.FILES$SEARCH_PLACEHOLDER)}
            data-testid="file-tree-search"
            className="h-8 w-full rounded-md border border-border bg-canvas-base ps-7 pe-7 text-sm text-contrast placeholder:text-muted focus:outline-none"
          />
          {isFiltering && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t(I18nKey.FILES$SEARCH_CLEAR)}
              title={t(I18nKey.FILES$SEARCH_CLEAR)}
              data-testid="file-tree-search-clear"
              className="absolute end-1 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted hover:text-contrast"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          )}
        </div>
      </div>
      {root.children.length === 0 ? (
        <div className="px-3 py-4 text-sm text-muted">
          {isFiltering
            ? t(I18nKey.FILES$SEARCH_NO_RESULTS)
            : t(I18nKey.FILES$NO_FILES)}
        </div>
      ) : (
        <ul
          className="py-1 custom-scrollbar-always"
          data-testid="file-tree-view"
        >
          {root.children.map((child) => (
            <TreeNode
              // Remount while filtering so every matching directory opens and
              // the results are visible without extra clicks.
              key={`${child.path}:${isFiltering}`}
              node={child}
              depth={0}
              defaultOpen={isFiltering}
              selectedPath={selectedPath}
              onSelectFile={onSelectFile}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
