import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { compile } from "@tailwindcss/node";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";

import { FileTreeView } from "#/components/features/files-tab/file-tree-view";

// FileTreeView composes the recursive TreeNode (extracted into its own file).
// The route-level files-tab test treats the tree as a black box, so these
// cover the tree's own user-facing behavior: empty state, directory
// expand/collapse, and file selection.
describe("FileTreeView", () => {
  it("shows the empty-state message and no tree when there are no files", () => {
    // Arrange + Act
    render(
      <FileTreeView paths={[]} selectedPath={null} onSelectFile={vi.fn()} />,
    );

    // Assert
    expect(screen.getByText("FILES$NO_FILES")).toBeInTheDocument();
    expect(screen.queryByTestId("file-tree-view")).not.toBeInTheDocument();
  });

  it("labels root files and shows each directory's file count", async () => {
    // Arrange
    const user = userEvent.setup();
    render(
      <FileTreeView
        paths={["README.md", "src/main.ts", "src/nested/greet.ts"]}
        selectedPath={null}
        onSelectFile={vi.fn()}
      />,
    );

    // Assert: root files and top-level areas are counted.
    expect(screen.getByTestId("file-tree-root-files-label")).toHaveTextContent(
      "FILES$ROOT_FILES",
    );
    expect(screen.getByTestId("file-tree-root-files-label")).toHaveTextContent(
      "1",
    );
    expect(screen.getByTestId("file-tree-dir-src")).toHaveTextContent("2");

    // Act + Assert: nested directories are counted after expansion.
    await user.click(screen.getByTestId("file-tree-dir-src"));
    expect(screen.getByTestId("file-tree-dir-src/nested")).toHaveTextContent(
      "1",
    );
  });

  it("opens and closes a directory with pointer and keyboard activation", async () => {
    // Arrange
    const user = userEvent.setup();
    render(
      <FileTreeView
        paths={["src/main.ts"]}
        selectedPath={null}
        onSelectFile={vi.fn()}
      />,
    );

    // Assert: the directory row shows but its nested file is hidden.
    expect(screen.getByTestId("file-tree-dir-src")).toBeInTheDocument();
    expect(
      screen.queryByTestId("file-tree-file-src/main.ts"),
    ).not.toBeInTheDocument();

    // Act: expand the directory.
    const directory = screen.getByTestId("file-tree-dir-src");
    await user.click(directory);

    // Assert: the nested file is now visible.
    expect(
      screen.getByTestId("file-tree-file-src/main.ts"),
    ).toBeInTheDocument();
    expect(directory).toHaveAttribute("aria-expanded", "true");

    // The focused native button must also collapse with Space and reopen with Enter.
    await user.keyboard(" ");
    expect(directory).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByTestId("file-tree-file-src/main.ts"),
    ).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(directory).toHaveAttribute("aria-expanded", "true");
  });

  it("navigates and expands the tree with arrow keys", async () => {
    // Arrange
    const user = userEvent.setup();
    render(
      <FileTreeView
        paths={["README.md", "src/main.ts"]}
        selectedPath={null}
        onSelectFile={vi.fn()}
      />,
    );
    const sourceDirectory = screen.getByTestId("file-tree-dir-src");
    sourceDirectory.focus();

    // Act + Assert: move between visible rows.
    await user.keyboard("{ArrowDown}");
    expect(screen.getByTestId("file-tree-file-README.md")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(sourceDirectory).toHaveFocus();

    // Act + Assert: expand, enter, and leave the directory.
    await user.keyboard("{ArrowRight}");
    expect(sourceDirectory).toHaveAttribute("aria-expanded", "true");
    expect(sourceDirectory).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByTestId("file-tree-file-src/main.ts")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(sourceDirectory).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(sourceDirectory).toHaveAttribute("aria-expanded", "false");
  });

  it("filters the tree to one named area and back to all areas", async () => {
    // Arrange
    const user = userEvent.setup();
    render(
      <FileTreeView
        paths={["README.md", "src/main.ts", "docs/readme.md"]}
        selectedPath={null}
        onSelectFile={vi.fn()}
      />,
    );
    const filter = screen.getByTestId("file-tree-area-filter");
    expect(screen.getByTestId("file-tree-dir-docs")).toBeInTheDocument();

    // Act: focus on src.
    await user.selectOptions(filter, "src");

    // Assert: only the chosen area remains.
    expect(screen.getByTestId("file-tree-dir-src")).toBeInTheDocument();
    expect(screen.queryByTestId("file-tree-dir-docs")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("file-tree-root-files-label"),
    ).not.toBeInTheDocument();

    // Act: show all areas again.
    await user.selectOptions(filter, "");

    // Assert: the other area and root files return.
    expect(screen.getByTestId("file-tree-dir-docs")).toBeInTheDocument();
    expect(
      screen.getByTestId("file-tree-root-files-label"),
    ).toBeInTheDocument();
  });

  it("expands and collapses every directory from the tree toolbar", async () => {
    // Arrange
    const user = userEvent.setup();
    render(
      <FileTreeView
        paths={["src/main.ts", "src/nested/deep/example.ts"]}
        selectedPath={null}
        onSelectFile={vi.fn()}
      />,
    );
    expect(
      screen.queryByTestId("file-tree-file-src/nested/deep/example.ts"),
    ).not.toBeInTheDocument();

    // Act: expand all.
    await user.click(screen.getByTestId("file-tree-expand-all"));

    // Assert: every directory is open and the deepest file is visible.
    for (const path of ["src", "src/nested", "src/nested/deep"]) {
      expect(screen.getByTestId(`file-tree-dir-${path}`)).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    }
    expect(
      screen.getByTestId("file-tree-file-src/nested/deep/example.ts"),
    ).toBeInTheDocument();

    // Act: collapse all.
    await user.click(screen.getByTestId("file-tree-collapse-all"));

    // Assert: the root directory closes and nested content disappears.
    expect(screen.getByTestId("file-tree-dir-src")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(
      screen.queryByTestId("file-tree-file-src/nested/deep/example.ts"),
    ).not.toBeInTheDocument();
  });

  it("reveals a directory requested by the area overview", async () => {
    // Arrange + Act
    render(
      <FileTreeView
        paths={["src/main.ts"]}
        selectedPath={null}
        onSelectFile={vi.fn()}
        revealPath="src"
      />,
    );

    // Assert
    expect(
      await screen.findByTestId("file-tree-file-src/main.ts"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("file-tree-dir-src")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("calls onSelectFile with the file path when a file row is activated", async () => {
    // Arrange
    const user = userEvent.setup();
    const onSelectFile = vi.fn();
    render(
      <FileTreeView
        paths={["README.md"]}
        selectedPath={null}
        onSelectFile={onSelectFile}
      />,
    );

    // Act
    const file = screen.getByTestId("file-tree-file-README.md");
    file.focus();
    await user.keyboard("{Enter}");

    // Assert
    expect(onSelectFile).toHaveBeenCalledTimes(1);
    expect(onSelectFile).toHaveBeenCalledWith("README.md");
  });

  it("compiles each rendered row's indentation from its owned depth value", async () => {
    // Arrange: root rows and three nested levels exercise both row types.
    const user = userEvent.setup();
    render(
      <FileTreeView
        paths={["README.md", "src/main.ts", "src/nested/deep/example.ts"]}
        selectedPath="src/nested/deep/example.ts"
        onSelectFile={vi.fn()}
      />,
    );
    for (const path of ["src", "src/nested", "src/nested/deep"]) {
      await user.click(screen.getByTestId(`file-tree-dir-${path}`));
    }
    const rows = [
      [screen.getByTestId("file-tree-dir-src"), 8],
      [screen.getByTestId("file-tree-dir-src/nested"), 20],
      [screen.getByTestId("file-tree-dir-src/nested/deep"), 32],
      [screen.getByTestId("file-tree-file-README.md"), 24],
      [screen.getByTestId("file-tree-file-src/main.ts"), 36],
      [screen.getByTestId("file-tree-file-src/nested/deep/example.ts"), 60],
    ] as const;
    const compiler = await compile(
      await readFile(resolve("src/tailwind.css"), "utf8"),
      { base: resolve("src"), onDependency: () => {} },
    );

    // Act: build only classes emitted by the real recursive tree.
    const css = compiler.build(rows.flatMap(([row]) => [...row.classList]));
    for (const [row, expectedIndent] of rows) {
      const declarations = [
        ...css.matchAll(/\.((?:\\.|[\w-])+)\s*\{([^}]+)\}/g),
      ]
        .filter(([, selector]) =>
          row.classList.contains(selector.replace(/\\(.)/g, "$1")),
        )
        .map(([, , body]) => body)
        .join("\n");
      const padding =
        /(?:^|\n)\s*padding-inline-start:\s*var\((--[\w-]+)\);/.exec(
          declarations,
        );

      // Assert: the generated property reader consumes this row's real value.
      // A missing utility or a mismatched reader/writer breaks the contract.
      expect(padding).not.toBeNull();
      expect(row.style.getPropertyValue(padding![1])).toBe(
        `${expectedIndent}px`,
      );
    }
  });
  it("filters nested files by search text and selects a result", async () => {
    // Arrange: the matching file is nested, so search must find it without
    // expanding its directory first.
    const user = userEvent.setup();
    const onSelectFile = vi.fn();
    render(
      <FileTreeView
        paths={["README.md", "src/main.ts", "src/تقرير.md"]}
        selectedPath={null}
        onSelectFile={onSelectFile}
      />,
    );

    // Act
    await user.type(screen.getByTestId("file-tree-search-input"), "تقرير");

    // Assert
    const result = screen.getByTestId("file-tree-search-result-src/تقرير.md");
    expect(result).toBeInTheDocument();
    expect(screen.getByTestId("file-tree-search-area-src")).toHaveTextContent(
      "src",
    );
    expect(screen.queryByTestId("file-tree-view")).not.toBeInTheDocument();
    await user.click(result);
    expect(onSelectFile).toHaveBeenCalledWith("src/تقرير.md");
  });

  it("shows a no-results message and restores the tree when cleared", async () => {
    // Arrange
    const user = userEvent.setup();
    render(
      <FileTreeView
        paths={["README.md", "src/main.ts"]}
        selectedPath={null}
        onSelectFile={vi.fn()}
      />,
    );
    const search = screen.getByTestId("file-tree-search-input");

    // Act + Assert: a miss replaces the tree with the empty message.
    await user.type(search, "missing-file");
    expect(screen.getByTestId("file-tree-search-empty")).toHaveTextContent(
      "FILES$SEARCH_NO_RESULTS",
    );

    // Act + Assert: clearing restores the normal tree.
    await user.click(screen.getByTestId("file-tree-search-clear"));
    expect(screen.getByTestId("file-tree-view")).toBeInTheDocument();
    expect(
      screen.queryByTestId("file-tree-search-empty"),
    ).not.toBeInTheDocument();
  });
});
