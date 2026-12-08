import { type CSSProperties } from "react";
import { Check, ChevronDown, ChevronRight, Square } from "lucide-react";

import FileIcon from "#/icons/file.svg?react";
import FolderIcon from "#/icons/folder.svg?react";
import { countFiles, FileTreeNode } from "#/utils/file-tree";
import { cn } from "#/utils/utils";

interface TreeNodeProps {
  node: FileTreeNode;
  depth: number;
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
  selectionMode?: boolean;
  selectedPaths?: string[];
  onTogglePath?: (path: string) => void;
  fileCount?: number;
  expandedPaths: Set<string>;
  onToggleDirectory: (path: string) => void;
}

export function TreeNode({
  node,
  depth,
  selectedPath,
  onSelectFile,
  selectionMode = false,
  selectedPaths = [],
  onTogglePath,
  fileCount,
  expandedPaths,
  onToggleDirectory,
}: TreeNodeProps) {
  const isOpen = expandedPaths.has(node.path);
  const indentPx = 8 + depth * 12;

  if (node.isDirectory) {
    return (
      <li>
        <button
          type="button"
          onClick={() => onToggleDirectory(node.path)}
          aria-expanded={isOpen}
          data-file-tree-row
          data-tree-depth={depth}
          data-tree-kind="directory"
          data-testid={`file-tree-dir-${node.path}`}
          className={cn(
            "flex w-full items-center gap-1.5 py-1 pe-2 ps-(--file-tree-row-indent) text-start text-sm text-contrast",
            "hover:bg-tertiary cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus",
          )}
          // per-row indentation computed from tree depth at runtime
          style={{ "--file-tree-row-indent": `${indentPx}px` } as CSSProperties}
        >
          <span
            aria-hidden
            className="inline-flex w-3.5 shrink-0 items-center justify-center text-muted"
          >
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
            )}
          </span>
          <FolderIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{node.name}</span>
          {fileCount !== undefined ? (
            <span className="ms-1 shrink-0 rounded-full bg-interactive-hover px-1.5 text-2xs tabular-nums text-muted">
              {fileCount}
            </span>
          ) : null}
        </button>
        {isOpen && node.children.length > 0 && (
          <ul>
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                onSelectFile={onSelectFile}
                selectionMode={selectionMode}
                selectedPaths={selectedPaths}
                onTogglePath={onTogglePath}
                fileCount={child.isDirectory ? countFiles(child) : undefined}
                expandedPaths={expandedPaths}
                onToggleDirectory={onToggleDirectory}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  const isSelected = selectedPath === node.path;
  const isChecked = selectedPaths.includes(node.path);
  return (
    <li>
      <button
        type="button"
        onClick={() =>
          selectionMode && onTogglePath
            ? onTogglePath(node.path)
            : onSelectFile(node.path)
        }
        data-file-tree-row
        data-tree-depth={depth}
        data-tree-kind="file"
        data-testid={`file-tree-file-${node.path}`}
        aria-pressed={selectionMode ? isChecked : undefined}
        className={cn(
          "flex w-full items-center gap-1.5 py-1 pe-2 ps-(--file-tree-row-indent) text-start text-sm",
          "hover:bg-tertiary cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus",
          isSelected || isChecked
            ? "bg-interactive-hover text-contrast"
            : "text-text-tertiary",
        )}
        // per-row indentation computed from tree depth at runtime
        style={
          { "--file-tree-row-indent": `${indentPx + 16}px` } as CSSProperties
        }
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
            ) : (
              <Square className="size-2.5 opacity-0" />
            )}
          </span>
        ) : (
          <FileIcon className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="truncate">{node.name}</span>
      </button>
    </li>
  );
}
