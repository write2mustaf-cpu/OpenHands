/**
 * Small workspace tree used by mock mode so the Files tab, editor, and file
 * discovery can be exercised without a real agent-server.
 */
export const MOCK_WORKSPACE_FILES: Record<string, string> = {
  "README.md": [
    "# Mock workspace",
    "",
    "This workspace is served by MSW so the Files tab works without a backend.",
    "",
    "- Edit a file and press Cmd/Ctrl+S.",
    "- Toggle word wrap, minimap, and font size from the editor settings menu.",
  ].join("\n"),
  "package.json": [
    "{",
    '  "name": "mock-workspace",',
    '  "private": true,',
    '  "scripts": {',
    '    "dev": "vite",',
    '    "test": "vitest run"',
    "  }",
    "}",
  ].join("\n"),
  "src/main.ts": [
    'import { greet } from "./greet";',
    "",
    "const names = [",
    '  "Ada",',
    '  "Grace",',
    '  "Linus",',
    "];",
    "",
    "for (const name of names) {",
    "  console.log(greet(name));",
    "}",
  ].join("\n"),
  "src/greet.ts": [
    "export function greet(name: string): string {",
    "  return `Hello, ${name}!`;",
    "}",
  ].join("\n"),
  "src/styles.css": [
    ":root {",
    "  color-scheme: light dark;",
    "  font-family: system-ui, sans-serif;",
    "}",
    "",
    "body {",
    "  margin: 0;",
    "  padding: 2rem;",
    "}",
  ].join("\n"),
};

export const MOCK_WORKSPACE_PATHS = Object.keys(MOCK_WORKSPACE_FILES);
