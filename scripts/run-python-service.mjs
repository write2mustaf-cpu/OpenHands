import { spawn } from "node:child_process";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const python =
  process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
const env = {
  ...process.env,
  PYTHONPATH: [join(root, "python"), process.env.PYTHONPATH]
    .filter(Boolean)
    .join(delimiter),
};

const child = spawn(
  python,
  ["-m", "agent_canvas_service", ...process.argv.slice(2)],
  {
    cwd: root,
    env,
    stdio: "inherit",
  },
);

child.on("error", (error) => {
  console.error(`Could not start the Python service: ${error.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 0);
});
