import { BookOpen, Boxes, FileCode2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import type { ToolRepositoryIndexTool } from "#/types/tool-repositories";

interface ToolIndexListProps {
  tools: ToolRepositoryIndexTool[];
  emptyLabel?: string;
}

export function ToolIndexList({ tools, emptyLabel }: ToolIndexListProps) {
  const { t } = useTranslation("openhands");

  if (tools.length === 0) {
    return (
      <p className="text-xs leading-5 text-muted">
        {emptyLabel ?? t(I18nKey.TOOL_REPOSITORIES$DISCOVERED_EMPTY)}
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-1.5" data-testid="tool-index-list">
      {tools.map((tool) => (
        <li
          key={`${tool.kind}:${tool.path}:${tool.name}`}
          className="flex min-w-0 items-start gap-2 rounded-xl bg-base-secondary px-2.5 py-2"
        >
          <span className="mt-0.5 text-muted" aria-hidden>
            {tool.kind === "module" ? (
              <Boxes className="size-3.5" />
            ) : tool.kind === "function" ? (
              <BookOpen className="size-3.5" />
            ) : (
              <FileCode2 className="size-3.5" />
            )}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-medium text-contrast">
              {tool.name}
            </span>
            <span
              className="block truncate text-2xs leading-4 text-muted"
              dir="ltr"
            >
              {tool.path}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
