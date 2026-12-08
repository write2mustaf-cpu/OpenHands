import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FolderOpen } from "lucide-react";
import FileIcon from "#/icons/file.svg?react";
import FolderIcon from "#/icons/folder.svg?react";
import { I18nKey } from "#/i18n/declaration";
import {
  workspaceBasename,
  workspaceDirname,
} from "#/utils/workspace-absolute-path";
import { cn } from "#/utils/utils";

interface WorkspaceAreasProps {
  paths: string[];
  onSelectFile: (path: string) => void;
  onRevealArea: (areaKey: string) => void;
  className?: string;
}

interface WorkspaceArea {
  key: string;
  name: string;
  isRoot: boolean;
  files: string[];
}

const COLLAPSED_FILE_LIMIT = 4;

function buildWorkspaceAreas(paths: string[]): WorkspaceArea[] {
  const groups = new Map<string, WorkspaceArea>();

  for (const path of paths) {
    const separator = path.indexOf("/");
    const isRoot = separator === -1;
    const key = isRoot ? "" : path.slice(0, separator);
    let area = groups.get(key);
    if (!area) {
      area = { key, name: key, isRoot, files: [] };
      groups.set(key, area);
    }
    area.files.push(path);
  }

  return [...groups.values()]
    .map((area) => ({
      ...area,
      files: [...area.files].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => {
      if (a.isRoot !== b.isRoot) return a.isRoot ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
}

function WorkspaceAreaCard({
  area,
  onSelectFile,
  onRevealArea,
}: {
  area: WorkspaceArea;
  onSelectFile: (path: string) => void;
  onRevealArea: (areaKey: string) => void;
}) {
  const { t } = useTranslation("openhands");
  const [isExpanded, setIsExpanded] = useState(false);
  const name = area.isRoot ? t(I18nKey.FILES$ROOT_FILES) : area.name;
  const visibleFiles = isExpanded
    ? area.files
    : area.files.slice(0, COLLAPSED_FILE_LIMIT);
  const hiddenCount = area.files.length - COLLAPSED_FILE_LIMIT;

  return (
    <section
      data-testid={`workspace-area-${area.key || "root"}`}
      className="overflow-hidden rounded-lg border border-border bg-surface-raised"
    >
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <span className="inline-flex size-4 shrink-0 items-center justify-center text-muted">
          {area.isRoot ? (
            <FileIcon className="size-3.5" />
          ) : (
            <FolderIcon className="size-3.5" />
          )}
        </span>
        <h4 className="min-w-0 flex-1 truncate text-xs font-semibold text-contrast">
          {name}
        </h4>
        <span className="shrink-0 rounded-full bg-interactive-hover px-1.5 py-0.5 text-2xs text-muted">
          {t(I18nKey.FILES$AREA_FILE_COUNT, { count: area.files.length })}
        </span>
        <button
          type="button"
          onClick={() => onRevealArea(area.key)}
          aria-label={t(I18nKey.FILES$SHOW_FILE_TREE)}
          title={t(I18nKey.FILES$SHOW_FILE_TREE)}
          data-testid={`workspace-area-reveal-${area.key || "root"}`}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-interactive-hover hover:text-contrast focus-visible:outline-2 focus-visible:outline-focus"
        >
          <FolderOpen className="size-3.5" aria-hidden />
        </button>
      </div>
      <ul className="p-1">
        {visibleFiles.map((file) => {
          const dir = workspaceDirname(file);
          const relativeDir =
            area.isRoot || dir === area.key
              ? ""
              : dir.startsWith(`${area.key}/`)
                ? dir.slice(area.key.length + 1)
                : dir;
          return (
            <li key={file}>
              <button
                type="button"
                onClick={() => onSelectFile(file)}
                title={file}
                aria-label={file}
                data-testid={`workspace-area-file-${file}`}
                className="group flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-start hover:bg-tertiary"
              >
                <FileIcon className="size-3.5 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate text-xs text-text-tertiary group-hover:text-contrast">
                  {workspaceBasename(file)}
                </span>
                {relativeDir ? (
                  <span
                    dir="auto"
                    className="max-w-[45%] truncate text-2xs text-muted"
                  >
                    {relativeDir}/
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
        {hiddenCount > 0 ? (
          <li>
            <button
              type="button"
              onClick={() => setIsExpanded((previous) => !previous)}
              aria-expanded={isExpanded}
              data-testid={`workspace-area-toggle-${area.key || "root"}`}
              className="flex w-full items-center justify-center gap-1 rounded-md px-2 py-1 text-2xs text-muted hover:bg-tertiary hover:text-contrast"
            >
              {isExpanded
                ? t(I18nKey.COMMON$VIEW_LESS)
                : t(I18nKey.FILES$MORE_FILES, { count: hiddenCount })}
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

/**
 * Named overview of the workspace's top-level areas. Shown when no file is
 * open so the tree is not the only way to discover what the agent can edit.
 */
export function WorkspaceAreas({
  paths,
  onSelectFile,
  onRevealArea,
  className,
}: WorkspaceAreasProps) {
  const { t } = useTranslation("openhands");
  const areas = buildWorkspaceAreas(paths);

  if (areas.length === 0) return null;

  return (
    <section
      className={cn("w-full text-start", className)}
      data-testid="workspace-areas"
      aria-label={t(I18nKey.FILES$WORKSPACE_AREAS)}
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
        <h3 className="text-2xs font-medium uppercase tracking-wide text-muted">
          {t(I18nKey.FILES$WORKSPACE_AREAS)}
        </h3>
        <span className="text-2xs text-muted">
          {t(I18nKey.FILES$AREA_FILE_COUNT, { count: paths.length })}
        </span>
      </div>
      <div className="grid max-h-80 gap-2 overflow-y-auto pe-1">
        {areas.map((area) => (
          <WorkspaceAreaCard
            key={area.key || "root"}
            area={area}
            onSelectFile={onSelectFile}
            onRevealArea={onRevealArea}
          />
        ))}
      </div>
    </section>
  );
}
